import type { Eyes } from '../room/eyes';
import type { Cut } from '../room/messages';
import type { Size } from '../room/size';
import demoPersonUrl from './demo-person.webp';
import demoRoomUrl from './demo-room.webp';

const WIDTH = 960;
const HEIGHT = 540;

/**
 * Exact eye centers in picture heights, measured by YuNet when extracting demo-person.webp,
 * so Spiral locks precisely onto the anime character's eyes.
 */
const DEMO_EYES: Eyes = {
  left: { x: 0.8569, y: 0.3943 },
  right: { x: 0.9245, y: 0.3949 },
};

/** Normalized 0..1 position of the hand seal in demo-person.webp for the preview hold ring. */
const DEMO_HANDS = { x: 0.5, y: 0.665, size: 0.14 } as const;

/** A bundled anime studio room and matching character cutout doing the seal. */
export interface DemoScene {
  readonly size: Size;
  readonly eyes: Eyes;
  /** Normalized 0..1 coordinates of the hands for the closing preview ring. */
  readonly hands: { readonly x: number; readonly y: number; readonly size: number };
  /** Static room + person frame, passed to Vanish as the "camera" source. */
  readonly composite: OffscreenCanvas;
  paintStill(pencil: CanvasRenderingContext2D): void;
  makeRoom(): Promise<ImageBitmap>;
  makeCut(): Promise<Cut>;
}

/** Loads the local synthetic anime room and character cutout once so the preview uses real VFX offline. */
export async function createDemoScene(): Promise<DemoScene> {
  const [roomImage, personImage] = await Promise.all([
    loadImage(demoRoomUrl),
    loadImage(demoPersonUrl),
  ]);

  const roomCanvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const room = roomCanvas.getContext('2d');
  if (!room) throw new Error('No 2D canvas for preview room');
  room.drawImage(roomImage, 0, 0, WIDTH, HEIGHT);

  const personCanvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const person = personCanvas.getContext('2d');
  if (!person) throw new Error('No 2D canvas for preview person');
  person.drawImage(personImage, 0, 0, WIDTH, HEIGHT);

  const composite = new OffscreenCanvas(WIDTH, HEIGHT);
  const both = composite.getContext('2d');
  if (!both) throw new Error('No 2D canvas for preview composite');
  both.drawImage(roomCanvas, 0, 0);
  both.drawImage(personCanvas, 0, 0);

  return {
    size: { width: WIDTH, height: HEIGHT },
    eyes: DEMO_EYES,
    hands: DEMO_HANDS,
    composite,
    paintStill(pencil) {
      pencil.drawImage(composite, 0, 0, WIDTH, HEIGHT);
    },
    makeRoom: () => createImageBitmap(roomCanvas),
    async makeCut() {
      const [roomBitmap, personBitmap] = await Promise.all([
        createImageBitmap(roomCanvas),
        createImageBitmap(personCanvas),
      ]);
      return { room: roomBitmap, person: personBitmap, eyes: DEMO_EYES };
    },
  };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image);
}
