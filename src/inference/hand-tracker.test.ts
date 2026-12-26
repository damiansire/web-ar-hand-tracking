import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { LoadProgress } from "../domain/load-progress";
import { HandTracker } from "./hand-tracker";
import type { downloadModelFiles, ModelFiles } from "./model-files";
import type { WorkerRequest, WorkerResponse } from "./protocol";

/**
 * Worker fake inyectable: ejerce la orquestación REAL de HandTracker (ruteo de
 * mensajes, init→ready, timeouts, release del gate) sin browser ni MediaPipe.
 * Captura los mensajes posteados y permite emitir respuestas del "worker".
 */
class FakeWorker {
  static instances: FakeWorker[] = [];
  posted: WorkerRequest[] = [];
  terminated = false;
  private listeners = new Map<string, Set<(ev: unknown) => void>>();

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(msg: WorkerRequest): void {
    this.posted.push(msg);
  }

  addEventListener(type: string, cb: (ev: unknown) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(cb);
  }

  removeEventListener(type: string, cb: (ev: unknown) => void): void {
    this.listeners.get(type)?.delete(cb);
  }

  terminate(): void {
    this.terminated = true;
  }

  /** Emite un mensaje del worker hacia el hilo principal. */
  emit(data: WorkerResponse): void {
    for (const cb of this.listeners.get("message") ?? []) cb({ data });
  }

  /** Emite un error del worker. */
  emitError(message: string): void {
    for (const cb of this.listeners.get("error") ?? []) cb({ message });
  }

  /** The script did not load: the browser fires a plain `Event`, without a message. */
  emitLoadFailure(): void {
    for (const cb of this.listeners.get("error") ?? []) cb({ type: "error" });
  }
}

const FILES: ModelFiles = {
  bundle: new Blob(["bundle"]),
  wasmLoader: new Blob(["loader"]),
  wasmBinary: new Blob(["wasm"]),
  model: new Blob(["model"]),
};

function makeTracker(
  captureBitmap?: typeof createImageBitmap,
  now?: () => number,
  downloadFiles: typeof downloadModelFiles = async () => FILES,
) {
  FakeWorker.instances = [];
  const tracker = new HandTracker({
    createWorker: () => new FakeWorker() as unknown as Worker,
    downloadFiles,
    createImageBitmap: captureBitmap ?? (vi.fn() as unknown as typeof createImageBitmap),
    ...(now ? { now } : {}),
  });
  return { tracker, worker: () => FakeWorker.instances.at(-1)! };
}

/** Starts the tracker and waits until its files are here and the worker got its 'init'. */
async function startInit(tracker: HandTracker) {
  const started = tracker.init();
  await new Promise((resolve) => setImmediate(resolve));
  return { started };
}

/** Tracker ya inicializado (init + ready), con el 'init' descartado de `posted`. */
async function readyTracker(
  captureBitmap?: typeof createImageBitmap,
  now?: () => number,
) {
  const { tracker, worker } = makeTracker(captureBitmap, now);
  const { started } = await startInit(tracker);
  worker().emit({ type: "ready", delegate: "GPU" });
  await started;
  const w = worker();
  w.posted.length = 0;
  return { tracker, worker: w };
}

/** <video> mínimo con tamaño válido para que track() intente capturar. */
function fakeVideo(): HTMLVideoElement {
  return { videoWidth: 640, videoHeight: 480 } as HTMLVideoElement;
}

/** Bitmap fake con close() espiable. */
function fakeBitmap() {
  return { close: vi.fn() } as unknown as ImageBitmap & {
    close: ReturnType<typeof vi.fn>;
  };
}

/**
 * The browser's `createImageBitmap` checks its receiver: called as a method of
 * anything but the global object it rejects with "Illegal invocation". A plain
 * `vi.fn()` does not, which is how that call went unnoticed here.
 */
function browserLikeCreateImageBitmap(bitmap: ImageBitmap) {
  return function (this: unknown): Promise<ImageBitmap> {
    return this === undefined || this === globalThis
      ? Promise.resolve(bitmap)
      : Promise.reject(new TypeError("Illegal invocation"));
  };
}

describe("HandTracker", () => {
  it("sends frames when it falls back to the browser's own createImageBitmap", async () => {
    vi.stubGlobal("createImageBitmap", browserLikeCreateImageBitmap(fakeBitmap()));
    try {
      const tracker = new HandTracker({
        createWorker: () => new FakeWorker() as unknown as Worker,
        downloadFiles: async () => FILES,
      });
      const { started } = await startInit(tracker);
      const worker = FakeWorker.instances.at(-1)!;
      worker.emit({ type: "ready", delegate: "GPU" });
      await started;

      await tracker.track(fakeVideo(), 1);

      expect(worker.posted.map((m) => m.type)).toEqual(["init", "frame"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("init: postea 'init' y resuelve al recibir 'ready'", async () => {
    const { tracker, worker } = makeTracker();
    const { started: ready } = await startInit(tracker);
    const w = worker();
    expect(w.posted[0]?.type).toBe("init");
    w.emit({ type: "ready", delegate: "GPU" });
    await expect(ready).resolves.toBeUndefined();
    expect(tracker.delegate).toBe("GPU");
  });

  it("init: timeout de GPU → recrea worker y reintenta forzando CPU", async () => {
    vi.useFakeTimers();
    try {
      const { tracker } = makeTracker();
      const ready = tracker.init();
      await vi.advanceTimersByTimeAsync(0);
      const first = FakeWorker.instances[0]!;
      // No respondemos: dejamos vencer el timeout de GPU (15s).
      await vi.advanceTimersByTimeAsync(15000);
      expect(first.terminated).toBe(true);
      // Se recreó un worker nuevo para el reintento CPU.
      expect(FakeWorker.instances.length).toBe(2);
      const second = FakeWorker.instances[1]!;
      const initReq = second.posted[0];
      expect(initReq?.type).toBe("init");
      expect(initReq && "forceCpu" in initReq && initReq.forceCpu).toBe(true);
      second.emit({ type: "ready", delegate: "CPU" });
      await expect(ready).resolves.toBeUndefined();
      expect(tracker.delegate).toBe("CPU");
    } finally {
      vi.useRealTimers();
    }
  });

  it("init: 'init-error' en GPU reintenta CPU; 'init-error' también ahí → rechaza", async () => {
    const { tracker } = makeTracker();
    const { started: ready } = await startInit(tracker);
    // Primer intento (GPU) falla: dispara el reintento forzando CPU.
    FakeWorker.instances[0]!.emit({ type: "init-error", message: "gpu boom" });
    await new Promise((resolve) => setImmediate(resolve)); // recrea el worker
    expect(FakeWorker.instances.length).toBe(2);
    // Segundo intento (CPU) también falla: ahora sí rechaza.
    FakeWorker.instances[1]!.emit({ type: "init-error", message: "cpu boom" });
    await expect(ready).rejects.toThrow("cpu boom");
  });

  it("track(): dropea (no postea frame) si el gate está ocupado", async () => {
    const capture = vi.fn(async () =>
      fakeBitmap(),
    ) as unknown as typeof createImageBitmap;
    const { tracker, worker } = makeTracker(capture);
    const { started: r } = await startInit(tracker);
    worker().emit({ type: "ready", delegate: "GPU" });
    await r;
    const w = worker();
    w.posted.length = 0; // descartamos el 'init'

    // Primer track toma el gate; el bitmap no se resolvió aún → sigue en vuelo.
    void tracker.track(fakeVideo(), 1);
    // Segundo track con el gate ocupado: debe dropear sin llamar a capture otra vez.
    await tracker.track(fakeVideo(), 2);
    expect(capture).toHaveBeenCalledTimes(1);
  });

  it("track(): si createImageBitmap rechaza, libera el gate (el próximo track reintenta)", async () => {
    const capture = vi
      .fn()
      .mockRejectedValueOnce(new Error("captura falló"))
      .mockResolvedValueOnce(fakeBitmap()) as unknown as typeof createImageBitmap;
    const { tracker, worker } = makeTracker(capture);
    const { started: r } = await startInit(tracker);
    worker().emit({ type: "ready", delegate: "GPU" });
    await r;

    await tracker.track(fakeVideo(), 1); // rechaza → catch libera el gate
    await tracker.track(fakeVideo(), 2); // gate libre → vuelve a capturar
    expect(capture).toHaveBeenCalledTimes(2);
  });

  it("dispose() durante el await del bitmap: lo cierra, libera el gate y NO lo postea", async () => {
    const bitmap = fakeBitmap();
    let resolveCapture!: (b: ImageBitmap) => void;
    const capture = vi.fn(
      () => new Promise<ImageBitmap>((res) => (resolveCapture = res)),
    ) as unknown as typeof createImageBitmap;
    const { tracker, worker } = makeTracker(capture);
    const { started: r } = await startInit(tracker);
    worker().emit({ type: "ready", delegate: "GPU" });
    await r;
    const w = worker();
    w.posted.length = 0;

    const tracking = tracker.track(fakeVideo(), 1);
    tracker.dispose(); // carrera: se descarta el tracker mientras esperamos el bitmap
    resolveCapture(bitmap);
    await tracking;

    expect(bitmap.close).toHaveBeenCalledTimes(1);
    // No se posteó ningún 'frame' a un worker muerto.
    expect(w.posted.some((m) => m.type === "frame")).toBe(false);
  });

  it("result: libera el gate y entrega los landmarks al listener", async () => {
    const capture = vi.fn(async () =>
      fakeBitmap(),
    ) as unknown as typeof createImageBitmap;
    const { tracker, worker } = makeTracker(capture);
    const { started: r } = await startInit(tracker);
    worker().emit({ type: "ready", delegate: "GPU" });
    await r;
    const w = worker();
    w.posted.length = 0;

    const results: unknown[] = [];
    tracker.onHands((hands, handedness) => results.push({ hands, handedness }));

    await tracker.track(fakeVideo(), 1); // postea frame, gate ocupado
    expect(w.posted.some((m) => m.type === "frame")).toBe(true);

    const landmarks = [[{ x: 0.1, y: 0.2, z: 0 }]];
    const handedness = [{ side: "Left", score: 0.9 }] as const;
    w.emit({
      type: "result",
      timestamp: 1,
      hands: landmarks,
      handedness: [...handedness],
    });
    expect(results).toEqual([{ hands: landmarks, handedness }]); // listener notificado

    // Gate liberado: el próximo track vuelve a postear.
    w.posted.length = 0;
    await tracker.track(fakeVideo(), 2);
    expect(w.posted.some((m) => m.type === "frame")).toBe(true);
  });

  it("detect-error: libera el gate sin notificar al listener", async () => {
    const capture = vi.fn(async () =>
      fakeBitmap(),
    ) as unknown as typeof createImageBitmap;
    const { tracker, worker } = makeTracker(capture);
    const { started: r } = await startInit(tracker);
    worker().emit({ type: "ready", delegate: "GPU" });
    await r;
    const w = worker();
    w.posted.length = 0;

    let notified = false;
    tracker.onHands(() => (notified = true));

    await tracker.track(fakeVideo(), 1);
    w.emit({ type: "detect-error", timestamp: 1, message: "fallo" });
    expect(notified).toBe(false);

    // Gate liberado pese al error: el próximo track vuelve a postear.
    w.posted.length = 0;
    await tracker.track(fakeVideo(), 2);
    expect(w.posted.some((m) => m.type === "frame")).toBe(true);
  });
});

/**
 * El gate de back-pressure no expira por diseño: sólo lo libera la respuesta del
 * worker. Si el worker se muere DESPUÉS del `ready` (abort de WASM, cuelgue del
 * delegate GPU, pérdida del contexto WebGL dentro del worker) esa respuesta no
 * llega nunca y el gate queda tomado de por vida: la cámara sigue prendida, el
 * render sigue a 60fps y la figura queda clavada, sin ningún error. Ese es el
 * modo de falla que estos tests cubren.
 */
describe("HandTracker: watchdog y señalización de fallos", () => {
  const captureOk = () =>
    vi.fn(async () => fakeBitmap()) as unknown as typeof createImageBitmap;

  it("un worker que nunca responde no deja el gate tomado para siempre", async () => {
    let clock = 0;
    const capture = captureOk();
    const { tracker, worker } = await readyTracker(capture, () => clock);

    await tracker.track(fakeVideo(), 1); // toma el gate; el worker no contesta
    expect(worker.posted.filter((m) => m.type === "frame")).toHaveLength(1);

    // Dentro de la ventana del watchdog el cuadro se sigue considerando en vuelo.
    clock = 1500;
    await tracker.track(fakeVideo(), 2);
    expect(worker.posted.filter((m) => m.type === "frame")).toHaveLength(1);

    // Pasada la ventana, el cuadro se da por perdido y el pipeline sigue.
    clock = 3000;
    await tracker.track(fakeVideo(), 3);
    expect(worker.posted.filter((m) => m.type === "frame")).toHaveLength(2);
    expect(tracker.getHealth().stalls).toBe(1);
  });

  it("tras varios cuadros perdidos seguidos avisa al shell con un mensaje accionable", async () => {
    let clock = 0;
    const { tracker } = await readyTracker(captureOk(), () => clock);
    const failures: string[] = [];
    tracker.onInferenceFailure((m) => failures.push(m));

    for (let i = 0; i < 4; i++) {
      await tracker.track(fakeVideo(), i);
      clock += 3000; // cada cuadro vence el watchdog
    }

    expect(failures).toHaveLength(1); // avisa una sola vez, no floodea
    expect(failures[0]).toContain("Recargá");
  });

  it("un 'error' del worker después del ready libera el gate y avisa", async () => {
    const capture = captureOk();
    const { tracker, worker } = await readyTracker(capture);
    const failures: string[] = [];
    tracker.onInferenceFailure((m) => failures.push(m));

    await tracker.track(fakeVideo(), 1);
    worker.posted.length = 0;
    worker.emitError("wasm abort");

    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("wasm abort");
    expect(tracker.getHealth().lastError).toBe("wasm abort");
    // Gate liberado: el pipeline no queda trabado por el worker muerto.
    await tracker.track(fakeVideo(), 2);
    expect(worker.posted.some((m) => m.type === "frame")).toBe(true);
  });

  it("detect-error: cuenta la racha, la expone y avisa recién si no corta", async () => {
    const capture = captureOk();
    const { tracker, worker } = await readyTracker(capture);
    const failures: string[] = [];
    tracker.onInferenceFailure((m) => failures.push(m));

    for (let i = 0; i < 29; i++) {
      await tracker.track(fakeVideo(), i);
      worker.emit({ type: "detect-error", timestamp: i, message: "detect boom" });
    }
    expect(tracker.getHealth().consecutiveDetectErrors).toBe(29);
    expect(tracker.getHealth().lastError).toBe("detect boom");
    expect(failures).toHaveLength(0); // todavía no es una avería

    await tracker.track(fakeVideo(), 29);
    worker.emit({ type: "detect-error", timestamp: 29, message: "detect boom" });
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain("detect boom");
  });

  it("un resultado bueno corta la racha de errores", async () => {
    const capture = captureOk();
    const { tracker, worker } = await readyTracker(capture);

    await tracker.track(fakeVideo(), 1);
    worker.emit({ type: "detect-error", timestamp: 1, message: "boom" });
    expect(tracker.getHealth().consecutiveDetectErrors).toBe(1);

    await tracker.track(fakeVideo(), 2);
    worker.emit({ type: "result", timestamp: 2, hands: [], handedness: [] });
    expect(tracker.getHealth().consecutiveDetectErrors).toBe(0);
  });
});

/**
 * The limit for starting the detector used to include the download: under 15 Mbps or so
 * the page left the GPU for the CPU, and under 2 Mbps it did not load at all.
 */
describe("HandTracker: la descarga no gasta el tiempo de arranque", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** A download that stays open until the test finishes it. */
  function openDownload() {
    let finish!: (files: ModelFiles) => void;
    let fail!: (reason: Error) => void;
    const download = vi.fn<typeof downloadModelFiles>(
      () =>
        new Promise((resolve, reject) => {
          finish = resolve;
          fail = reject;
        }),
    );
    const { tracker } = makeTracker(undefined, undefined, download);
    return {
      tracker,
      download,
      finish: () => finish(FILES),
      fail: (reason: Error) => fail(reason),
    };
  }
  const minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);

  it("a ten minute download still starts on the GPU, with its whole 15 s", async () => {
    const { tracker, finish } = openDownload();
    const phases: LoadProgress[] = [];
    const ready = tracker.init((p) => phases.push(p));
    await minutes(10);
    expect(FakeWorker.instances).toHaveLength(0);

    finish();
    await vi.advanceTimersByTimeAsync(14_999);
    const worker = FakeWorker.instances[0]!;
    expect(phases).toEqual([{ phase: "starting" }]);
    expect(worker.terminated).toBe(false);
    expect(worker.posted).toMatchObject([{ type: "init", forceCpu: false }]);

    worker.emit({ type: "ready", delegate: "GPU" });
    await ready;
    expect(tracker.delegate).toBe("GPU");
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it("the CPU retry gets the same files, without another download", async () => {
    const { tracker, download, finish } = openDownload();
    const ready = tracker.init();
    finish();
    await vi.advanceTimersByTimeAsync(15_000);
    const retry = FakeWorker.instances[1]!;
    expect(retry.posted).toMatchObject([{ type: "init", forceCpu: true }]);
    const [request] = retry.posted;
    if (request?.type !== "init") throw new Error("the retry was not started");
    expect(request.model).toBe(FILES.model);
    expect(request.wasmBinary).toBe(FILES.wasmBinary);
    expect(download).toHaveBeenCalledTimes(1);
    retry.emit({ type: "ready", delegate: "CPU" });
    await ready;
  });

  it("a failed download is reported as it is and never tries the CPU", async () => {
    const { tracker, fail } = openDownload();
    const ready = tracker.init();
    fail(new Error("sin conexión"));
    await expect(ready).rejects.toThrow("sin conexión");
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it("a worker whose script does not load fails at once and never tries the CPU", async () => {
    const { tracker, finish } = openDownload();
    const ready = expect(tracker.init()).rejects.toThrow("Recargala");
    await minutes(1); // the files take a while: the worker must not exist yet
    finish();
    await vi.advanceTimersByTimeAsync(0);
    FakeWorker.instances[0]!.emitLoadFailure();
    await ready; // without moving the clock: nobody waits for the 15 s
    expect(FakeWorker.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("an exception inside the worker does try the CPU", async () => {
    const { tracker, finish } = openDownload();
    const ready = tracker.init();
    finish();
    await vi.advanceTimersByTimeAsync(0);
    FakeWorker.instances[0]!.emitError("wasm abort");
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeWorker.instances[0]!.terminated).toBe(true);
    const retry = FakeWorker.instances[1]!;
    expect(retry.posted).toMatchObject([{ type: "init", forceCpu: true }]);
    retry.emit({ type: "ready", delegate: "CPU" });
    await ready;
  });

  it("says what to do when neither the GPU nor the CPU start", async () => {
    const { tracker, finish } = openDownload();
    const ready = expect(tracker.init()).rejects.toThrow("no terminó de arrancar");
    finish();
    await minutes(1);
    await ready;
  });

  it("dispose() while it downloads cancels it and starts nothing", async () => {
    const { tracker, download, finish } = openDownload();
    const ready = expect(tracker.init()).rejects.toThrow("se descartó");
    tracker.dispose();
    expect(download.mock.calls[0]![0].signal.aborted).toBe(true);
    finish(); // even if the last byte had already arrived
    await ready;
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it("dispose() while the worker starts does not create another worker", async () => {
    const { tracker, finish } = openDownload();
    const ready = expect(tracker.init()).rejects.toThrow("se descartó");
    finish();
    await vi.advanceTimersByTimeAsync(0);
    tracker.dispose();
    await minutes(1);
    await ready;
    expect(FakeWorker.instances).toHaveLength(1);
  });
});
