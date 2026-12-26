/**
 * Downloads everything the inference worker needs, before the worker starts.
 *
 * MediaPipe can fetch these files by itself, but then nobody sees the bytes: the time
 * limit for starting the detector was also counting the download, and on a slow
 * connection it gave up on the GPU (and later on everything) while the files were still
 * on their way. Here the download is watched by lack of progress and not by total time,
 * and the CPU retry reuses the same files instead of downloading them again.
 *
 * This is also where the files are checked against their pinned hash. Two of them are
 * third-party code that runs in the same worker that sees the camera, so nothing leaves
 * this module, and no worker exists, until all of them match. A `Blob` cannot change
 * after that, so what was checked is what runs.
 */
import { HAND_LANDMARKER_MODEL, MEDIAPIPE_FILES, MEDIAPIPE_PACKAGE_URL } from "../config";
import { DownloadMeter, type LoadProgress } from "../domain/load-progress";
import { StallWatchdog } from "./stall-watchdog";

/** Blobs: posting one to a worker does not copy its bytes, so the retry is free. */
export interface ModelFiles {
  readonly bundle: Blob;
  readonly wasmLoader: Blob;
  readonly wasmBinary: Blob;
  readonly model: Blob;
}

/**
 * How long the download can go without a single byte before it counts as dead. Long
 * enough for a phone to change networks, short enough to not leave anyone staring.
 */
export const STALL_LIMIT_MS = 20_000;

/** A download that failed, with a message that is ready to be shown. */
export class DownloadError extends Error {
  override readonly name = "DownloadError";
}

export interface DownloadOptions {
  readonly onProgress: (progress: LoadProgress) => void;
  /** Cancels the download (the tracker was disposed). */
  readonly signal: AbortSignal;
  /** Injectable for tests; the browser's own by default. */
  readonly fetch?: typeof fetch;
  /** Injectable for tests; the pinned ones by default. */
  readonly files?: RemoteFiles;
}

export interface RemoteFile {
  readonly url: string;
  readonly type: string;
  /** Size once decompressed. */
  readonly bytes: number;
  /** SRI format: `sha256-<base64>`. */
  readonly sha256: string;
}

export type RemoteFiles = Record<keyof ModelFiles, RemoteFile>;

/** The module MediaPipe itself uses to find out whether the browser has WASM SIMD. */
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0,
  253, 15, 253, 98, 11,
]);

export function pinnedFiles(hasSimd: boolean): RemoteFiles {
  const packaged = (path: keyof typeof MEDIAPIPE_FILES, type: string): RemoteFile => ({
    url: `${MEDIAPIPE_PACKAGE_URL}/${path}`,
    type,
    ...MEDIAPIPE_FILES[path],
  });
  const wasm = hasSimd ? "vision_wasm_internal" : "vision_wasm_nosimd_internal";
  return {
    bundle: packaged("vision_bundle.cjs", "text/javascript"),
    wasmLoader: packaged(`wasm/${wasm}.js`, "text/javascript"),
    wasmBinary: packaged(`wasm/${wasm}.wasm`, "application/wasm"),
    model: { type: "application/octet-stream", ...HAND_LANDMARKER_MODEL },
  };
}

export async function downloadModelFiles({
  onProgress,
  signal,
  fetch: fetchFile = (input, init) => fetch(input, init),
  files = pinnedFiles(WebAssembly.validate(SIMD_PROBE)),
}: DownloadOptions): Promise<ModelFiles> {
  const abort = new AbortController();
  const cancel = (): void => abort.abort();
  signal.addEventListener("abort", cancel);
  if (signal.aborted) cancel();
  let stalled = false;
  const watchdog = new StallWatchdog(STALL_LIMIT_MS, () => {
    stalled = true;
    abort.abort();
  });

  const meter = new DownloadMeter(Object.values(files).map((file) => file.bytes));

  const load = async (file: RemoteFile): Promise<Blob> => {
    const response = await fetchFile(file.url, { signal: abort.signal });
    watchdog.kick();
    if (!response.ok) {
      throw new DownloadError(
        `El servidor no entregó el detector de manos (error ${response.status}). Probá de nuevo en unos minutos.`,
      );
    }
    const content = await readBody(response, file.type, (bytes) => {
      watchdog.kick();
      onProgress(meter.add(bytes));
    });
    const actual = await sha256Sri(content);
    if (actual !== file.sha256) {
      // For whoever has to find out which file it was; the screen does not need it.
      console.error(`${file.url}: ${actual}, expected ${file.sha256}`);
      throw new DownloadError(
        "El detector de manos llegó dañado o cambiado, así que no se ejecutó. Probá con otra conexión o más tarde.",
      );
    }
    return content;
  };

  try {
    onProgress({ phase: "connecting" });
    watchdog.kick();
    const [bundle, wasmLoader, wasmBinary, model] = await Promise.all([
      load(files.bundle),
      load(files.wasmLoader),
      load(files.wasmBinary),
      load(files.model),
    ]);
    return { bundle, wasmLoader, wasmBinary, model };
  } catch (err: unknown) {
    // One file is enough to fail: the others are not worth the user's data any more.
    abort.abort();
    if (stalled) {
      throw new DownloadError(
        `La descarga del detector de manos se detuvo: pasaron ${STALL_LIMIT_MS / 1000} segundos sin recibir datos. Revisá tu conexión y reintentá.`,
      );
    }
    if (err instanceof DownloadError || signal.aborted) throw err;
    throw new DownloadError(
      "Se cortó la descarga del detector de manos. Revisá tu conexión y reintentá.",
      { cause: err },
    );
  } finally {
    watchdog.stop();
    signal.removeEventListener("abort", cancel);
  }
}

/**
 * SHA-256 of the file, in SRI format (`sha256-<base64>`). The `integrity` option of
 * `fetch` does the same comparison, but it holds the response back until the last byte:
 * there would be no progress to show, and a slow download would look like a dead one.
 */
async function sha256Sri(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return `sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}`;
}

async function readBody(
  response: Response,
  type: string,
  onBytes: (bytes: number) => void,
): Promise<Blob> {
  if (response.body === null) throw new Error(`Respuesta sin contenido: ${response.url}`);
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(chunks, { type });
    chunks.push(value);
    onBytes(value.byteLength);
  }
}
