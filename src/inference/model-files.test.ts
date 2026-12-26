import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { HAND_LANDMARKER_MODEL, MEDIAPIPE_FILES, MEDIAPIPE_PACKAGE_URL } from "../config";
import type { LoadProgress } from "../domain/load-progress";
import {
  downloadModelFiles,
  DownloadError,
  pinnedFiles,
  STALL_LIMIT_MS,
  type ModelFiles,
  type RemoteFile,
  type RemoteFiles,
} from "./model-files";

/** The fake network sends zeros, so each file is pinned to that many zeros. */
function zeros(url: string, type: string, bytes: number): RemoteFile {
  const digest = createHash("sha256").update(new Uint8Array(bytes)).digest("base64");
  return { url, type, bytes, sha256: `sha256-${digest}` };
}

const FILES: RemoteFiles = {
  bundle: zeros("/bundle.cjs", "text/javascript", 100),
  wasmLoader: zeros("/loader.js", "text/javascript", 200),
  wasmBinary: zeros("/binary.wasm", "application/wasm", 300),
  model: zeros("/model.task", "application/octet-stream", 1000),
};

/** One file on the fake network: the test decides when each byte arrives. */
interface Transfer {
  readonly url: string;
  readonly signal: AbortSignal;
  respond(init?: ResponseInit): void;
  /** `bytes` times the same value: zero, unless the test wants another content. */
  send(bytes: number, value?: number): void;
  end(): void;
  cut(): void;
}

function fakeNetwork() {
  const transfers: Transfer[] = [];
  const fetchFile = vi.fn(
    (input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init?.signal;
        if (!signal) throw new Error("the download must be cancellable");
        let controller!: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>;
        const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
          start: (c) => void (controller = c),
        });
        const fail = (reason: unknown): void => {
          reject(reason);
          controller.error(reason);
        };
        signal.addEventListener("abort", () => fail(signal.reason));
        transfers.push({
          url: String(input),
          signal,
          respond: (responseInit) => resolve(new Response(body, responseInit)),
          send: (bytes, value = 0) =>
            controller.enqueue(new Uint8Array(bytes).fill(value)),
          end: () => controller.close(),
          cut: () => fail(new TypeError("network error")),
        });
      }),
  );
  const find = (part: string): Transfer => {
    const found = transfers.find((t) => t.url.endsWith(part));
    if (!found) throw new Error(`nobody asked for ${part}`);
    return found;
  };
  return { fetchFile, transfers, find };
}

/** Starts a download and keeps its outcome, so that a rejection always has an owner. */
function start(network: ReturnType<typeof fakeNetwork>) {
  const progress: LoadProgress[] = [];
  const cancel = new AbortController();
  let outcome: ModelFiles | Error | null = null;
  const settled = downloadModelFiles({
    onProgress: (p) => progress.push(p),
    signal: cancel.signal,
    fetch: network.fetchFile,
    files: FILES,
  }).then(
    (files) => void (outcome = files),
    (err: unknown) => {
      outcome = err instanceof Error ? err : new Error(String(err));
    },
  );
  return { progress, cancel, settled, outcome: () => outcome };
}

const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);

describe("downloadModelFiles", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("a slow download that keeps moving always gets there", async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const t of network.transfers) t.respond();
    // One small piece every 19 seconds, for more than half an hour.
    for (let i = 0; i < 100; i++) {
      await seconds(19);
      network.find(".task").send(10);
    }
    network.find(".cjs").send(100);
    network.find(".js").send(200);
    network.find(".wasm").send(300);
    for (const t of network.transfers) t.end();
    await download.settled;

    const files = download.outcome();
    if (files === null || files instanceof Error) throw new Error("should have finished");
    expect(files.model.size).toBe(1000);
    // The MIME types matter: importScripts and streaming compilation check them.
    expect(files.bundle.type).toBe("text/javascript");
    expect(files.wasmLoader.type).toBe("text/javascript");
    expect(files.wasmBinary.type).toBe("application/wasm");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("gives up when nothing arrives for a while, and stops every transfer", async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const t of network.transfers) t.respond();
    await seconds(5);
    network.find(".wasm").send(1000);

    await seconds(STALL_LIMIT_MS / 1000 - 1);
    expect(download.outcome()).toBeNull();
    await seconds(1);
    expect(download.outcome()).toBeInstanceOf(DownloadError);
    expect(String(download.outcome())).toContain("20 segundos sin recibir datos");
    expect(network.transfers.map((t) => t.signal.aborted)).toEqual(Array(4).fill(true));
  });

  it("also gives up when the servers never answer", async () => {
    const download = start(fakeNetwork());
    await seconds(STALL_LIMIT_MS / 1000);
    expect(download.outcome()).toBeInstanceOf(DownloadError);
  });

  it("a connection cut halfway fails at once, with a message to act on", async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const t of network.transfers) t.respond();
    network.find(".task").send(1000);
    await seconds(1);
    network.find(".task").cut();
    await seconds(0);

    expect(download.outcome()).toBeInstanceOf(DownloadError);
    expect(String(download.outcome())).toContain("Revisá tu conexión y reintentá");
    // The other files are not worth the user's data any more.
    expect(network.find(".wasm").signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("says so when the server refuses a file", async () => {
    const network = fakeNetwork();
    const download = start(network);
    network.find(".task").respond({ status: 503 });
    await seconds(0);
    expect(String(download.outcome())).toContain("error 503");
  });

  it("cancelling stops the transfers and leaves no timer behind", async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const t of network.transfers) t.respond();
    await seconds(1);
    download.cancel.abort();
    await seconds(0);
    expect(download.outcome()).toBeInstanceOf(Error);
    expect(network.transfers.every((t) => t.signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("knows the total from the first byte", async () => {
    const network = fakeNetwork();
    const download = start(network);
    network.find(".wasm").respond();
    await seconds(0);
    network.find(".wasm").send(50);
    await seconds(0);

    expect(download.progress).toEqual([
      { phase: "connecting" },
      { phase: "downloading", receivedBytes: 50, totalBytes: 1600 },
    ]);
  });

  it.each(["bundle", "wasmLoader", "wasmBinary", "model"] as const)(
    "refuses a %s that is not the pinned one, whatever the size",
    async (name) => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const network = fakeNetwork();
      const download = start(network);
      for (const t of network.transfers) t.respond();
      await seconds(0);
      const tampered = network.find(FILES[name].url);
      tampered.send(FILES[name].bytes - 1);
      tampered.send(1, 7); // the last byte is not a zero
      tampered.end();
      // The other three are still on their way: one is enough to stop.
      await download.settled;

      expect(download.outcome()).toBeInstanceOf(DownloadError);
      expect(String(download.outcome())).toContain("no se ejecutó");
      expect(network.transfers.map((t) => t.signal.aborted)).toEqual(Array(4).fill(true));
      expect(logged.mock.calls[0]?.[0]).toContain(FILES[name].url);
      logged.mockRestore();
    },
  );
});

describe("pinnedFiles", () => {
  it.each([
    [true, "wasm/vision_wasm_internal"],
    [false, "wasm/vision_wasm_nosimd_internal"],
  ] as const)("SIMD %s: %s, each file with its own pin", (hasSimd, wasm) => {
    const files = pinnedFiles(hasSimd);
    expect(files.bundle).toMatchObject({
      url: `${MEDIAPIPE_PACKAGE_URL}/vision_bundle.cjs`,
      ...MEDIAPIPE_FILES["vision_bundle.cjs"],
    });
    expect(files.wasmLoader).toMatchObject({
      url: `${MEDIAPIPE_PACKAGE_URL}/${wasm}.js`,
      ...MEDIAPIPE_FILES[`${wasm}.js`],
    });
    expect(files.wasmBinary).toMatchObject({
      url: `${MEDIAPIPE_PACKAGE_URL}/${wasm}.wasm`,
      ...MEDIAPIPE_FILES[`${wasm}.wasm`],
    });
    expect(files.model).toMatchObject(HAND_LANDMARKER_MODEL);
  });
});
