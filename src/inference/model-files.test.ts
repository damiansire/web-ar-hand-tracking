import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MEDIAPIPE, MEDIAPIPE_FILE_BYTES } from "../config";
import type { LoadProgress } from "../domain/load-progress";
import {
  downloadModelFiles,
  DownloadError,
  STALL_LIMIT_MS,
  type ModelFiles,
} from "./model-files";

/** One file on the fake network: the test decides when each byte arrives. */
interface Transfer {
  readonly url: string;
  readonly signal: AbortSignal;
  respond(init?: ResponseInit): void;
  send(bytes: number): void;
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
          send: (bytes) => controller.enqueue(new Uint8Array(bytes)),
          end: () => controller.close(),
          cut: () => fail(new TypeError("network error")),
        });
      }),
  );
  const find = (part: string): Transfer => {
    const found = transfers.find((t) => t.url.includes(part));
    if (!found) throw new Error(`nobody asked for ${part}`);
    return found;
  };
  return { fetchFile, transfers, find };
}

/** Starts a download and keeps its outcome, so that a rejection always has an owner. */
function start(network: ReturnType<typeof fakeNetwork>, hasSimd = true) {
  const progress: LoadProgress[] = [];
  const cancel = new AbortController();
  let outcome: ModelFiles | Error | null = null;
  downloadModelFiles({
    onProgress: (p) => progress.push(p),
    signal: cancel.signal,
    fetch: network.fetchFile,
    hasSimd,
  }).then(
    (files) => (outcome = files),
    (err: unknown) => (outcome = err instanceof Error ? err : new Error(String(err))),
  );
  return { progress, cancel, outcome: () => outcome };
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
    for (const t of network.transfers) t.end();
    await seconds(0);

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

  it("knows the total from the pinned sizes and the length of the model", async () => {
    const network = fakeNetwork();
    const download = start(network);
    for (const t of network.transfers) {
      t.respond(t.url.includes(".task") ? { headers: { "content-length": "7000" } } : {});
    }
    await seconds(0);
    network.find(".wasm").send(500);
    await seconds(0);

    expect(download.progress[0]).toEqual({ phase: "connecting" });
    expect(download.progress.at(-1)).toEqual({
      phase: "downloading",
      receivedBytes: 500,
      totalBytes:
        MEDIAPIPE_FILE_BYTES["vision_bundle.cjs"] +
        MEDIAPIPE_FILE_BYTES["wasm/vision_wasm_internal.js"] +
        MEDIAPIPE_FILE_BYTES["wasm/vision_wasm_internal.wasm"] +
        7000,
    });
  });

  it.each<[string, Record<string, string>]>([
    ["does not say it", {}],
    ["compresses it", { "content-length": "7000", "content-encoding": "gzip" }],
  ])("has no total when the server of the model %s", async (_, headers) => {
    const network = fakeNetwork();
    const download = start(network);
    for (const t of network.transfers) t.respond({ headers });
    await seconds(0);
    network.find(".task").send(500);
    await seconds(0);
    expect(download.progress.at(-1)).toMatchObject({
      receivedBytes: 500,
      totalBytes: null,
    });
  });

  it("asks for the build without SIMD where the browser does not have it", () => {
    const network = fakeNetwork();
    start(network, false);
    expect(network.transfers.map((t) => t.url)).toEqual([
      MEDIAPIPE.bundle,
      `${MEDIAPIPE.wasmBase}/vision_wasm_nosimd_internal.js`,
      `${MEDIAPIPE.wasmBase}/vision_wasm_nosimd_internal.wasm`,
      MEDIAPIPE.handLandmarkerModel,
    ]);
  });
});
