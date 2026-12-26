/**
 * Cliente del worker de inferencia para el hilo principal.
 *
 * Se encarga de: arrancar el worker, capturar cuadros del <video> como
 * `ImageBitmap` (transferibles, sin copia), aplicar back-pressure (un solo
 * cuadro en vuelo) y entregar los últimos landmarks vía callback.
 */
import type { NormalizedLandmark } from "../domain/hand-tracking";
import type { Handedness } from "../domain/hand-side";
import type { WorkerRequest, WorkerResponse } from "./protocol";
import type { LoadProgress } from "../domain/load-progress";
import { supportsGpuDelegate } from "../domain/platform";
import { BackPressure } from "./back-pressure";
import { downloadModelFiles, type ModelFiles } from "./model-files";
import { RollingStats } from "../domain/perf-metrics";

/** Snapshot de latencia de inferencia (ida y vuelta al worker), en ms. */
export interface InferenceLatencyStats {
  readonly count: number;
  readonly meanMs: number;
  readonly p95Ms: number;
}

/**
 * Salud del pipeline de inferencia, para diagnóstico. Sin esto, un worker mudo o
 * una detección que falla en bucle se ven exactamente igual que "no hay manos en
 * cámara": la app parece viva y el tracking está muerto.
 */
export interface InferenceHealth {
  /** Cuadros que vencieron el watchdog sin respuesta del worker. */
  readonly stalls: number;
  /** `detect-error` seguidos (se resetea con el primer resultado bueno). */
  readonly consecutiveDetectErrors: number;
  /** Último mensaje de error del worker, o `null` si nunca falló. */
  readonly lastError: string | null;
}

/** The hands of one result and, in the same order, the label of each one. */
export type HandsListener = (
  hands: NormalizedLandmark[][],
  handedness: readonly Handedness[],
) => void;

/** Aviso de que la inferencia dejó de funcionar (mensaje accionable para el usuario). */
export type InferenceFailureListener = (message: string) => void;

/**
 * Tiempo sin respuesta del worker que se considera cuadro perdido. ~8x el p95
 * medido (docs/perf/results.md): por debajo de eso es latencia normal, por encima
 * el cuadro no vuelve más.
 */
const STALL_MS = 2000;
/** Cuadros perdidos seguidos antes de avisar al shell (~6s de tracking congelado). */
const MAX_STALLS = 3;
/** `detect-error` seguidos antes de avisar (~1s a 30fps de detección fallando). */
const MAX_DETECT_ERRORS = 30;

/**
 * Time to start the detector (compile the WASM, load the model, warm up the delegate)
 * once its files are here. The download is not included: it has its own watchdog.
 */
const GPU_START_LIMIT_MS = 15_000;
const CPU_START_LIMIT_MS = 30_000;

/**
 * Inyectables para test: una fábrica de `Worker` fake, la descarga y un `createImageBitmap`
 * stub. En producción se usan los reales (Worker clásico + global del browser),
 * así no cambia el comportamiento.
 */
export interface HandTrackerDeps {
  /** Fábrica del Worker (cada llamada debe devolver una instancia nueva). */
  createWorker?: () => Worker;
  /** Descarga de los archivos de MediaPipe (por defecto, la real). */
  downloadFiles?: typeof downloadModelFiles;
  /** Captura del cuadro como ImageBitmap (por defecto el global del browser). */
  createImageBitmap?: typeof createImageBitmap;
  /** Reloj monótono en ms (por defecto `performance.now`), inyectable para test. */
  now?: () => number;
}

/**
 * The script of the worker did not load (a 404 right after a deploy, no connection). It
 * says nothing about the GPU, so it must not end in the CPU attempt.
 */
class WorkerLoadError extends Error {
  override readonly name = "WorkerLoadError";
}

export class HandTracker {
  /** `null` until the files are here: see `attempt`. */
  private worker: Worker | null = null;
  // Back-pressure de un solo cuadro en vuelo (lógica pura testeada).
  private gate = new BackPressure();
  private ready = false;
  private disposed = false;
  private listener: HandsListener | null = null;
  private readonly workerFactory: () => Worker;
  private readonly downloadFiles: typeof downloadModelFiles;
  /** Cancels the download if the tracker is disposed while it loads. */
  private readonly loading = new AbortController();
  private readonly captureBitmap: typeof createImageBitmap;
  /** Delegate efectivamente usado, para diagnóstico. */
  delegate: "GPU" | "CPU" | null = null;
  // Latencia real de inferencia (ida-y-vuelta al worker), medida con
  // `performance.now()`: se marca `inflightSentAt` justo antes del
  // `postMessage` del cuadro y se cierra la muestra al recibir el resultado
  // (o el error) correspondiente. El back-pressure de un solo cuadro en vuelo
  // (`BackPressure`) garantiza que no hay ambigüedad de a qué envío
  // corresponde cada respuesta. Ventana de 120 muestras (~4s a 30fps).
  private readonly latency = new RollingStats(120);
  private inflightSentAt: number | null = null;
  private readonly now: () => number;
  // Salud del pipeline: cuadros que nunca volvieron (watchdog) y errores de
  // detección seguidos. Un worker mudo o una detección que falla en bucle se ven
  // igual que "no hay manos", así que se cuentan y se reportan.
  private stalls = 0;
  private consecutiveDetectErrors = 0;
  private lastError: string | null = null;
  private failureListener: InferenceFailureListener | null = null;
  private failureNotified = false;

  constructor(deps: HandTrackerDeps = {}) {
    // Worker clásico (sin `type: "module"`): el worker no tiene imports ESM y
    // carga MediaPipe con `importScripts`. Ver nota en el archivo del worker.
    this.workerFactory =
      deps.createWorker ??
      (() => new Worker(new URL("./hand-landmarker.worker.ts", import.meta.url)));
    this.downloadFiles = deps.downloadFiles ?? downloadModelFiles;
    this.captureBitmap = deps.createImageBitmap ?? createImageBitmap;
    this.now = deps.now ?? (() => performance.now());
  }

  /**
   * Descarga los archivos, arranca el worker y resuelve cuando el modelo quedó
   * cargado. Intenta GPU primero; si no responde a tiempo (algunos navegadores
   * cuelgan el worker con el delegate GPU), recrea el worker y reintenta forzando
   * CPU con los mismos archivos. Una descarga lenta o fallida nunca lleva a CPU.
   */
  async init(onProgress: (progress: LoadProgress) => void = () => {}): Promise<void> {
    const files = await this.downloadFiles({ onProgress, signal: this.loading.signal });
    this.throwIfDisposed();
    onProgress({ phase: "starting" });
    try {
      await this.attempt(files, false, GPU_START_LIMIT_MS);
    } catch (err: unknown) {
      this.throwIfDisposed();
      if (err instanceof WorkerLoadError) throw err;
      this.worker?.terminate(); // pudo quedar colgado en la init de GPU
      this.gate.reset(); // worker nuevo: no hay nada en vuelo
      await this.attempt(files, true, CPU_START_LIMIT_MS);
    }
  }

  /** A disposed tracker must not create a worker that nobody would stop. */
  private throwIfDisposed(): void {
    if (this.disposed) throw new Error("El detector se descartó mientras cargaba.");
  }

  /**
   * One start of the detector, in a worker of its own. The worker is created here and
   * not before: if its script does not load, the `error` event fires only once, and
   * during the download nobody would be listening.
   */
  private attempt(
    files: ModelFiles,
    forceCpu: boolean,
    timeoutMs: number,
  ): Promise<void> {
    const worker = this.workerFactory();
    this.worker = worker;
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        clearTimeout(timer);
      };
      const onError = (e: ErrorEvent) => {
        if (settled) return;
        settled = true;
        cleanup();
        // An exception inside the worker always brings a message; a script that did
        // not load is a plain `Event` without one.
        reject(
          e.message
            ? new Error(`Worker error: ${e.message}`)
            : new WorkerLoadError(
                "No se pudo cargar una parte de la página. Recargala y probá de nuevo.",
              ),
        );
      };
      const onMessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        if (msg.type === "ready") {
          if (settled) return;
          settled = true;
          cleanup();
          this.ready = true;
          this.delegate = msg.delegate;
          worker.addEventListener("message", this.onResult);
          // Listeners PERMANENTES de fallo del worker. `cleanup()` acaba de sacar
          // los de la init, y sin estos un worker que muere después del ready
          // (abort de WASM, cuelgue del delegate GPU) no genera ninguna señal: el
          // gate de back-pressure queda tomado y el tracking se congela mudo.
          worker.addEventListener("error", this.onWorkerFailure);
          worker.addEventListener("messageerror", this.onWorkerFailure);
          resolve();
        } else if (msg.type === "init-error") {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error(msg.message));
        }
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(
          new Error(
            "El detector de manos no terminó de arrancar. Cerrá otras pestañas o programas pesados y reintentá.",
          ),
        );
      }, timeoutMs);
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      const req: WorkerRequest = {
        type: "init",
        ...files,
        forceCpu,
        // Gate por navegador (la lógica testeada): el worker confirma luego con
        // su `hasWebGl2()` real, por eso acá asumimos WebGL2 presente. `navigator`
        // es global del browser pero no existe en Node < 21 (donde corren los
        // tests): lo guardamos para no romper fuera del browser.
        allowGpu: supportsGpuDelegate(
          typeof navigator !== "undefined" ? navigator.userAgent : "",
          true,
        ),
      };
      worker.postMessage(req);
    });
  }

  onHands(listener: HandsListener): void {
    this.listener = listener;
  }

  /**
   * Aviso de que la inferencia dejó de funcionar de forma persistente (worker
   * mudo o detección fallando en bucle). El shell lo usa para mostrar un estado
   * de error accionable en vez de dejar la app "viva pero ciega".
   */
  onInferenceFailure(listener: InferenceFailureListener): void {
    this.failureListener = listener;
  }

  /**
   * Envía un cuadro del video al worker. Si todavía hay uno procesándose,
   * lo descarta (mejor saltear cuadros que acumular latencia).
   */
  async track(source: HTMLVideoElement, timestamp: number): Promise<void> {
    const { worker } = this;
    if (!this.ready || worker === null) return;
    this.releaseIfStalled();
    if (!this.gate.tryAcquire()) return; // dropea si hay uno en vuelo
    const vw = source.videoWidth;
    const vh = source.videoHeight;
    if (!vw || !vh) {
      this.gate.release(); // todavía no hay cuadro de video: liberamos el gate
      return;
    }
    try {
      // Reducimos el cuadro a ~320px en el lado mayor (preservando aspecto)
      // antes de mandarlo al worker: el detector no necesita más resolución y
      // así abaratamos el createImageBitmap, la transferencia y el preprocesado.
      const scale = Math.min(1, 320 / Math.max(vw, vh));
      // Detached on purpose: `this.captureBitmap(...)` would call the browser's
      // `createImageBitmap` with the tracker as receiver, and it rejects that with
      // "Illegal invocation". The catch below would then drop every single frame.
      const captureBitmap = this.captureBitmap;
      const bitmap = await captureBitmap(source, {
        resizeWidth: Math.round(vw * scale),
        resizeHeight: Math.round(vh * scale),
        resizeQuality: "low",
      });
      // Carrera con dispose(): si el tracker se descartó mientras esperábamos el
      // bitmap, NO lo posteamos a un worker muerto (se fugaría sin .close()).
      // Lo cerramos acá y soltamos el gate (K-2).
      if (this.disposed) {
        bitmap.close();
        this.gate.release();
        return;
      }
      const req: WorkerRequest = { type: "frame", bitmap, timestamp };
      this.inflightSentAt = this.now();
      worker.postMessage(req, [bitmap]);
    } catch {
      this.inflightSentAt = null;
      this.gate.release();
    }
  }

  private onResult = (event: MessageEvent<WorkerResponse>) => {
    const msg = event.data;
    if (msg.type === "result") {
      this.recordLatency();
      this.gate.release();
      // Un resultado bueno cierra la racha de fallos: sólo nos importan los
      // errores CONSECUTIVOS (una detección suelta que falla no es una avería).
      this.consecutiveDetectErrors = 0;
      this.stalls = 0;
      this.listener?.(msg.hands, msg.handedness);
    } else if (msg.type === "detect-error") {
      // El cuadro en vuelo falló en el worker: liberamos el back-pressure para
      // no quedar trabados, y dejamos que el próximo cuadro reintente. No
      // contabilizamos su latencia (no representa una detección real).
      this.inflightSentAt = null;
      this.gate.release();
      // El worker manda un mensaje de error y antes se descartaba entero: la app
      // quedaba viva pero ciega, sin señal para el usuario ni para el que
      // diagnostica. Ahora se cuenta, se guarda y, si la racha no corta, se avisa.
      this.lastError = msg.message;
      this.consecutiveDetectErrors++;
      if (this.consecutiveDetectErrors >= MAX_DETECT_ERRORS) {
        this.notifyFailure(
          `Se detuvo la detección de manos (${msg.message}). Recargá para reintentar.`,
        );
      }
    }
  };

  /** Fallo duro del worker (murió o mandó algo no clonable) tras el `ready`. */
  private onWorkerFailure = (event: Event) => {
    // `ErrorEvent` trae `message`, `messageerror` no. Se comprueba en runtime en
    // vez de asumir el tipo: `ErrorEvent` como global no existe en todos los
    // entornos donde corre este cliente (por ejemplo Node, en los tests).
    const detail: unknown = (event as { message?: unknown }).message;
    const message =
      typeof detail === "string" && detail !== ""
        ? detail
        : "el worker de inferencia dejó de responder";
    this.lastError = message;
    // El cuadro en vuelo nunca va a volver: soltamos el gate para no trabar el
    // pipeline y avisamos, en vez de congelar el tracking en silencio.
    this.inflightSentAt = null;
    this.gate.release();
    this.notifyFailure(
      `Se detuvo la detección de manos (${message}). Recargá para reintentar.`,
    );
  };

  /**
   * Watchdog del gate de back-pressure: si el cuadro en vuelo lleva más de
   * `STALL_MS` sin respuesta, no vuelve más. El gate no expira por diseño, así
   * que sin esto un worker colgado dejaba `inFlight` tomado para siempre: cámara
   * prendida, render a 60fps y la figura clavada donde estaba, sin ningún error.
   */
  private releaseIfStalled(): void {
    if (this.inflightSentAt === null) return;
    if (this.now() - this.inflightSentAt <= STALL_MS) return;
    this.inflightSentAt = null;
    this.gate.release();
    this.stalls++;
    if (this.stalls >= MAX_STALLS) {
      this.notifyFailure(
        "Se detuvo la detección de manos (el worker no responde). Recargá para reintentar.",
      );
    }
  }

  /** Avisa al shell una sola vez: el objetivo es un estado visible, no un flood. */
  private notifyFailure(message: string): void {
    if (this.failureNotified || this.disposed) return;
    this.failureNotified = true;
    this.failureListener?.(message);
  }

  /** Cierra la muestra de latencia del cuadro en vuelo, si había uno. */
  private recordLatency(): void {
    if (this.inflightSentAt === null) return;
    this.latency.push(this.now() - this.inflightSentAt);
    this.inflightSentAt = null;
  }

  /** Snapshot de la latencia de inferencia medida (ventana reciente), o `null` sin muestras. */
  getLatencyStats(): InferenceLatencyStats | null {
    if (this.latency.count === 0) return null;
    return {
      count: this.latency.count,
      meanMs: this.latency.mean,
      p95Ms: this.latency.p95(),
    };
  }

  /** Salud del pipeline de inferencia (cuadros perdidos, errores, último mensaje). */
  getHealth(): InferenceHealth {
    return {
      stalls: this.stalls,
      consecutiveDetectErrors: this.consecutiveDetectErrors,
      lastError: this.lastError,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.loading.abort();
    this.worker?.removeEventListener("error", this.onWorkerFailure);
    this.worker?.removeEventListener("messageerror", this.onWorkerFailure);
    this.worker?.terminate();
  }
}
