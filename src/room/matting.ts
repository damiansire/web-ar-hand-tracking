import type { InferenceSession, Tensor, TypedTensor } from 'onnxruntime-web/wasm';
import type { Size } from './size';

/** The model takes the picture and the photo of the room, so it does not have to guess what is the person. */
export async function findPerson(
  model: InferenceSession,
  makeTensor: (numbers: Float32Array, shape: readonly number[]) => Tensor,
  picture: Uint8ClampedArray,
  room: Uint8ClampedArray,
  { width, height }: Size,
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const shape = [1, 3, height, width];
  const { pha, fgr } = await model.run(
    { src: makeTensor(toPlanes(picture), shape), bgr: makeTensor(toPlanes(room), shape) },
    ['pha', 'fgr'],
  );
  return toPicture(numbersOf(pha), numbersOf(fgr));
}

export function numbersOf(tensor: Tensor | undefined): Float32Array {
  if (tensor?.type !== 'float32') throw new Error('The model gave no numbers');
  return (tensor as TypedTensor<'float32'>).data;
}

/** The pixels of a canvas as the model takes them: one whole colour after the other, from 0 to 1. */
export function toPlanes(rgba: Uint8ClampedArray): Float32Array {
  const pixels = rgba.length / 4;
  const planes = new Float32Array(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    for (let colour = 0; colour < 3; colour++) {
      planes[pixels * colour + i] = (rgba[i * 4 + colour] ?? 0) / 255;
    }
  }
  return planes;
}

/**
 * The person as the pixels of a canvas. The colours are the ones the model gives and not the ones of the
 * picture, because in the hair those are mixed with the room.
 */
export function toPicture(
  opacity: Float32Array,
  colours: Float32Array,
): Uint8ClampedArray<ArrayBuffer> {
  const pixels = opacity.length;
  const rgba = new Uint8ClampedArray(pixels * 4);
  for (let i = 0; i < pixels; i++) {
    for (let colour = 0; colour < 3; colour++) {
      rgba[i * 4 + colour] = (colours[pixels * colour + i] ?? 0) * 255;
    }
    rgba[i * 4 + 3] = (opacity[i] ?? 0) * 255;
  }
  return rgba;
}
