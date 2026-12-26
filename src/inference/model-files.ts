/**
 * Downloads everything the inference worker needs, before the worker starts.
 *
 * MediaPipe can fetch these files by itself, but then nobody sees the bytes: the time
 * limit for starting the detector was also counting the download, and on a slow
 * connection it gave up on the GPU (and later on everything) while the files were still
 * on their way. Here the download is watched by lack of progress and not by total time,
 * and the CPU retry reuses the same files instead of downloading them again.
 */
import { MEDIAPIPE, MEDIAPIPE_FILE_BYTES } from "../config";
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
  readonly hasSimd?: boolean;
}

interface RemoteFile {
  readonly url: string;
  readonly type: string;
  /** Size once decompressed, or `null` to take it from the response. */
  readonly bytes: number | null;
}

/** The module MediaPipe itself uses to find out whether the browser has WASM SIMD. */
const SIMD_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0,
  253, 15, 253, 98, 11,
]);

function remoteFiles(hasSimd: boolean): Record<keyof ModelFiles, RemoteFile> {
  const wasm = hasSimd ? "vision_wasm_internal" : "vision_wasm_nosimd_internal";
  return {
    bundle: {
      url: MEDIAPIPE.bundle,
      type: "text/javascript",
      bytes: MEDIAPIPE_FILE_BYTES["vision_bundle.cjs"],
    },
    wasmLoader: {
      url: `${MEDIAPIPE.wasmBase}/${wasm}.js`,
      type: "text/javascript",
      bytes: MEDIAPIPE_FILE_BYTES[`wasm/${wasm}.js`],
    },
    wasmBinary: {
      url: `${MEDIAPIPE.wasmBase}/${wasm}.wasm`,
      type: "application/wasm",
      bytes: MEDIAPIPE_FILE_BYTES[`wasm/${wasm}.wasm`],
    },
    model: {
      url: MEDIAPIPE.handLandmarkerModel,
      type: "application/octet-stream",
      bytes: null,
    },
  };
}

export async function downloadModelFiles({
  onProgress,
  signal,
  fetch: fetchFile = (input, init) => fetch(input, init),
  hasSimd = WebAssembly.validate(SIMD_PROBE),
}: DownloadOptions): Promise<ModelFiles> {
  const files = remoteFiles(hasSimd);
  const abort = new AbortController();
  const cancel = (): void => abort.abort();
  signal.addEventListener("abort", cancel);
  if (signal.aborted) cancel();
  let stalled = false;
  const watchdog = new StallWatchdog(STALL_LIMIT_MS, () => {
    stalled = true;
    abort.abort();
  });

  const request = async (file: RemoteFile): Promise<Response> => {
    const response = await fetchFile(file.url, { signal: abort.signal });
    watchdog.kick();
    if (!response.ok) {
      throw new DownloadError(
        `El servidor no entregó el detector de manos (error ${response.status}). Probá de nuevo en unos minutos.`,
      );
    }
    return response;
  };

  try {
    onProgress({ phase: "connecting" });
    watchdog.kick();
    // All the responses first and the bodies after: that way the total is known from the
    // first byte that is shown, and the text does not change its unit halfway.
    const [bundle, wasmLoader, wasmBinary, model] = await Promise.all([
      request(files.bundle),
      request(files.wasmLoader),
      request(files.wasmBinary),
      request(files.model),
    ]);
    const meter = new DownloadMeter([
      files.bundle.bytes ?? announcedBytes(bundle),
      files.wasmLoader.bytes ?? announcedBytes(wasmLoader),
      files.wasmBinary.bytes ?? announcedBytes(wasmBinary),
      files.model.bytes ?? announcedBytes(model),
    ]);
    const read = (response: Response, file: RemoteFile): Promise<Blob> =>
      readBody(response, file.type, (bytes) => {
        watchdog.kick();
        onProgress(meter.add(bytes));
      });
    const blobs = await Promise.all([
      read(bundle, files.bundle),
      read(wasmLoader, files.wasmLoader),
      read(wasmBinary, files.wasmBinary),
      read(model, files.model),
    ]);
    return {
      bundle: blobs[0],
      wasmLoader: blobs[1],
      wasmBinary: blobs[2],
      model: blobs[3],
    };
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
 * Size the server announces, or `null` if it does not say or if it is the size of a
 * compressed body: what we count are the bytes that come out decompressed.
 */
function announcedBytes(response: Response): number | null {
  const encoding = response.headers.get("content-encoding");
  if (encoding !== null && encoding !== "identity") return null;
  const length = Number(response.headers.get("content-length") ?? NaN);
  return Number.isInteger(length) && length > 0 ? length : null;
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
