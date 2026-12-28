import type { Size } from './size';

interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Where the eyes of the person are, in heights of the picture. Left is the left of who looks at the picture. */
export interface Eyes {
  readonly left: Spot;
  readonly right: Spot;
}

/** The longest side of what the model looks at. With less, somebody far from the camera has no face. */
const LONGEST = 320;

/** The model reads squares of these many pixels, and the sides have to be whole ones of the largest. */
const STEPS = [8, 16, 32] as const;

/** How sure it has to be that there is a face, from 0 to 1. */
const SURE = 0.6;

/** The picture made smaller to look for a face, and what is left of the sides. */
export interface Look extends Size {
  readonly scale: number;
}

export function lookAt({ width, height }: Size): Look {
  const scale = Math.min(1, LONGEST / Math.max(width, height));
  const whole = (side: number) => Math.ceil((side * scale) / 32) * 32;
  return { width: whole(width), height: whole(height), scale };
}

/** The pixels of a canvas as this model takes them: one whole colour after the other, from blue to red. */
export function toBluePlanes(rgba: Uint8ClampedArray): Float32Array {
  const pixels = rgba.length / 4;
  const planes = new Float32Array(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    for (let colour = 0; colour < 3; colour++) {
      planes[pixels * colour + i] = rgba[i * 4 + 2 - colour] ?? 0;
    }
  }
  return planes;
}

/**
 * The eyes of the face that the model is most sure of. `isPerson` says if a pixel of the picture is of who leaves:
 * a photo on the wall also has eyes.
 */
export function findEyes(
  output: (name: string) => Float32Array,
  look: Look,
  { width, height }: Size,
  isPerson: (x: number, y: number) => boolean,
): Eyes | undefined {
  // The model can say that an eye is out of the picture, where there is nobody to look at.
  const isSeen = ({ x, y }: Spot) =>
    x >= 0 && y >= 0 && x <= width - 1 && y <= height - 1 && isPerson(x, y);
  let best: { readonly sure: number; readonly eyes: Eyes } | undefined;
  for (const step of STEPS) {
    const [face, there, points] = ['cls', 'obj', 'kps'].map((name) =>
      output(`${name}_${String(step)}`),
    );
    if (!face || !there || !points) throw new Error('The model gave no faces');
    const columns = look.width / step;
    for (let i = 0; i < face.length; i++) {
      const sure = Math.sqrt(part(face[i]) * part(there[i]));
      if (sure < (best?.sure ?? SURE)) continue;
      // The first two of its five points: then come the nose and the mouth.
      const eye = (which: number) => ({
        x: (((points[i * 10 + which * 2] ?? 0) + (i % columns)) * step) / look.scale,
        y: (((points[i * 10 + which * 2 + 1] ?? 0) + Math.floor(i / columns)) * step) / look.scale,
      });
      const [left, right] = [eye(0), eye(1)];
      if (![left, right].every(isSeen)) continue;
      const inHeights = ({ x, y }: Spot) => ({ x: x / height, y: y / height });
      best = { sure, eyes: { left: inHeights(left), right: inHeights(right) } };
    }
  }
  return best?.eyes;
}

function part(value = 0): number {
  return Math.min(1, Math.max(0, value));
}
