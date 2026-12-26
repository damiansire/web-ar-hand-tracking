/**
 * What the loading screen says while the hand detector is on its way, as data. The
 * download lives in `src/inference/model-files.ts` and the pixels in
 * `src/ui/screens.ts`; this module only knows bytes and words.
 */
export type LoadProgress =
  | { readonly phase: "connecting" }
  | {
      readonly phase: "downloading";
      readonly receivedBytes: number;
      /** `null` when the size of at least one file is not known. */
      readonly totalBytes: number | null;
    }
  | { readonly phase: "starting" };

/** Adds up the bytes of several files that arrive at the same time. */
export class DownloadMeter {
  private receivedBytes = 0;
  private readonly expectedBytes: number | null;

  constructor(sizes: ReadonlyArray<number | null>) {
    let total: number | null = 0;
    for (const size of sizes) {
      total = total === null || size === null ? null : total + size;
    }
    this.expectedBytes = total;
  }

  add(bytes: number): LoadProgress {
    this.receivedBytes += bytes;
    // More bytes than announced means the announced size was wrong. No percentage is
    // better than one stuck at 100% while the download goes on.
    const totalBytes =
      this.expectedBytes !== null && this.receivedBytes <= this.expectedBytes
        ? this.expectedBytes
        : null;
    return { phase: "downloading", receivedBytes: this.receivedBytes, totalBytes };
  }
}

export interface ProgressView {
  readonly text: string;
  /** How full the bar is, 0..1, or `null` when there is no honest number for it. */
  readonly fraction: number | null;
}

export function describeProgress(progress: LoadProgress): ProgressView {
  switch (progress.phase) {
    case "connecting":
      return { text: "Conectando…", fraction: 0 };
    case "downloading": {
      const { receivedBytes, totalBytes } = progress;
      if (totalBytes === null || totalBytes === 0) {
        return { text: `Descargados ${megabytes(receivedBytes)} MB`, fraction: null };
      }
      const fraction = receivedBytes / totalBytes;
      return { text: `Descargando: ${Math.floor(fraction * 100)} %`, fraction };
    }
    case "starting":
      return { text: "Preparando el detector…", fraction: 1 };
    default: {
      const unhandled: never = progress;
      throw new Error(`Fase de carga sin texto: ${JSON.stringify(unhandled)}`);
    }
  }
}

function megabytes(bytes: number): string {
  return (bytes / 1e6).toFixed(1).replace(".", ",");
}
