import * as ort from 'onnxruntime-web/wasm';
import type { Failed } from '../worker/asker';
import { matchLight } from './light';
import { findPerson } from './matting';
import type { Answer, Question } from './messages';
import modelUrl from './model/background-matting-v2.onnx?url';
import { sizeToCut, type Size } from './size';

const canvas = new OffscreenCanvas(1, 1);
const pencil = canvas.getContext('2d', { willReadFrequently: true });
let model: ort.InferenceSession | undefined;
let photo: ImageBitmap | undefined;

async function open(): Promise<Answer> {
  // More than one needs two headers that GitHub Pages does not send.
  ort.env.wasm.numThreads = 1;
  model = await ort.InferenceSession.create(modelUrl, { executionProviders: ['wasm'] });
  return { answer: 'ready' };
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

  const makeTensor = (numbers: Float32Array, shape: readonly number[]) =>
    new ort.Tensor('float32', numbers, shape);
  const person = await findPerson(model, makeTensor, now, room, size);
  matchLight(room, now, person, size);
  const [personPicture, roomPicture] = await Promise.all(
    [person, room].map((rgba) => createImageBitmap(new ImageData(rgba, size.width, size.height))),
  );
  if (!personPicture || !roomPicture) throw new Error('A part of the cut is missing');
  return { answer: 'cut', cut: { person: personPicture, room: roomPicture } };
}

function pixels(picture: ImageBitmap, { width, height }: Size): Uint8ClampedArray<ArrayBuffer> {
  if (!pencil) throw new Error('No canvas');
  canvas.width = width;
  canvas.height = height;
  pencil.imageSmoothingQuality = 'high';
  pencil.drawImage(picture, 0, 0, width, height);
  const { data } = pencil.getImageData(0, 0, width, height);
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
