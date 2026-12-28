import * as ort from 'onnxruntime-web/wasm';
import type { Failed } from '../worker/asker';
import { findEyes, lookAt, toBluePlanes, type Eyes } from './eyes';
import { matchLight } from './light';
import { findPerson, numbersOf } from './matting';
import type { Answer, Question } from './messages';
import modelUrl from './model/background-matting-v2.onnx?url';
import facesUrl from './model/yunet.onnx?url';
import { sizeToCut, type Size } from './size';

/** How long to wait for what finds the eyes, in milliseconds. After that they leave without it, and nothing else waits. */
const EYES_LATE = 10_000;

const canvas = new OffscreenCanvas(1, 1);
const pencil = canvas.getContext('2d', { willReadFrequently: true });
const WITH: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'] };
let model: ort.InferenceSession | undefined;
let faces: ort.InferenceSession | undefined;
let photo: ImageBitmap | undefined;

async function open(): Promise<Answer> {
  // More than one needs two headers that GitHub Pages does not send.
  ort.env.wasm.numThreads = 1;
  [model, faces] = await Promise.all([
    ort.InferenceSession.create(modelUrl, WITH),
    openFaces().catch((error: unknown) => {
      console.info('Nobody looks for the eyes.', error);
      return undefined;
    }),
  ]);
  return { answer: 'ready' };
}

async function openFaces(): Promise<ort.InferenceSession> {
  const answer = await fetch(facesUrl, { signal: AbortSignal.timeout(EYES_LATE) });
  if (!answer.ok) throw new Error(`The model answered ${String(answer.status)}`);
  return ort.InferenceSession.create(new Uint8Array(await answer.arrayBuffer()), WITH);
}

function keep(empty: ImageBitmap): Answer {
  photo?.close();
  photo = empty;
  return { answer: 'kept' };
}

async function cut(picture: ImageBitmap): Promise<Answer> {
  if (!model || !photo) throw new Error('There is no model or no photo of the room');
  const size = sizeToCut(picture);
  const now = pixels(picture, size);
  picture.close();
  const room = pixels(photo, size);

  const person = await findPerson(model, makeTensor, now, room, size);
  const eyes = await lookForEyes(now, person, size).catch((error: unknown) => {
    console.info('The eyes were not found.', error);
    return undefined;
  });
  matchLight(room, now, person, size);
  // Asked for, because each browser has its own way, and what paints the spiral adds these colours to the room: in
  // Firefox all of it would be almost white.
  const how = { premultiplyAlpha: 'premultiply' } as const;
  const [personPicture, roomPicture] = await Promise.all(
    [person, room].map((rgba) =>
      createImageBitmap(new ImageData(rgba, size.width, size.height), how),
    ),
  );
  if (!personPicture || !roomPicture) throw new Error('A part of the cut is missing');
  return { answer: 'cut', cut: { person: personPicture, room: roomPicture, eyes } };
}

function makeTensor(numbers: Float32Array, shape: readonly number[]): ort.Tensor {
  return new ort.Tensor('float32', numbers, shape);
}

/** In what the camera sees, and not in the cut: without a head around, a face is not one. */
async function lookForEyes(
  now: Uint8ClampedArray<ArrayBuffer>,
  person: Uint8ClampedArray,
  size: Size,
): Promise<Eyes | undefined> {
  if (!faces) return undefined;
  const look = lookAt(size);
  const whole = await createImageBitmap(new ImageData(now, size.width, size.height));
  const seen = { width: size.width * look.scale, height: size.height * look.scale };
  const small = pixels(whole, seen, look);
  whole.close();
  const input = makeTensor(toBluePlanes(small), [1, 3, look.height, look.width]);
  const outputs = await faces.run({ input });
  const isPerson = (x: number, y: number) =>
    (person[(Math.round(y) * size.width + Math.round(x)) * 4 + 3] ?? 0) > 127;
  return findEyes((name) => numbersOf(outputs[name]), look, size, isPerson);
}

/** The picture at this size, in the corner of a canvas that can be larger. */
function pixels(
  picture: ImageBitmap,
  { width, height }: Size,
  canvasSize: Size = { width, height },
): Uint8ClampedArray<ArrayBuffer> {
  if (!pencil) throw new Error('No canvas');
  canvas.width = canvasSize.width;
  canvas.height = canvasSize.height;
  pencil.imageSmoothingQuality = 'high';
  pencil.drawImage(picture, 0, 0, width, height);
  const { data } = pencil.getImageData(0, 0, canvasSize.width, canvasSize.height);
  // They leave without a cut, or their room would take the light of a black picture.
  if (data[3] === 0) throw new Error('The picture is empty');
  return data;
}

async function answer(question: Question): Promise<void> {
  let answer: Answer | Failed;
  try {
    if (question.ask === 'open') answer = await open();
    else if (question.ask === 'keep') answer = keep(question.photo);
    else answer = await cut(question.picture);
  } catch (error) {
    answer = { answer: 'failed', reason: String(error) };
  }
  const give = answer.answer === 'cut' ? [answer.cut.person, answer.cut.room] : [];
  self.postMessage(answer, { transfer: give });
}

self.onmessage = ({ data }: MessageEvent<Question>) => {
  void answer(data);
};
