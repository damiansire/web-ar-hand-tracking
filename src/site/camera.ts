/** Why there is no camera, in the terms of the person: each one is solved in a different way. */
export type CameraProblem = 'blocked' | 'missing' | 'busy' | 'unsupported';

export class CameraError extends Error {
  readonly problem: CameraProblem;

  constructor(problem: CameraProblem, cause?: unknown) {
    super(`No camera: ${problem}`, { cause });
    this.problem = problem;
  }
}

const PROBLEMS: Readonly<Record<string, CameraProblem>> = {
  NotAllowedError: 'blocked',
  NotFoundError: 'missing',
  NotReadableError: 'busy',
};

/** There is no limit of time: the browser is asking the person, who may take as long as they want. */
export async function openCamera(): Promise<MediaStream> {
  // The types say it is always there, but a page without https does not have it.
  const devices = navigator.mediaDevices as MediaDevices | undefined;
  if (!devices) throw new CameraError('unsupported');
  try {
    return await devices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : '';
    throw new CameraError(PROBLEMS[name] ?? 'busy', error);
  }
}

/** How long a camera that was already allowed can take to give its first picture, in milliseconds. */
const FIRST_PICTURE = 10_000;

export async function showCamera(camera: MediaStream, video: HTMLVideoElement): Promise<void> {
  video.srcObject = camera;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new CameraError('busy'));
    }, FIRST_PICTURE);
  });
  try {
    await Promise.race([video.play(), late]);
  } catch (error) {
    throw error instanceof CameraError ? error : new CameraError('busy', error);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether it stopped by itself: unplugged, or taken away by the browser. */
export function wentOff(camera: MediaStream): boolean {
  return camera.getTracks().some((track) => track.readyState === 'ended');
}

export function closeCamera(camera: MediaStream): void {
  for (const track of camera.getTracks()) track.stop();
}
