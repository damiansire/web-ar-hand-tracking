import * as ort from 'onnxruntime-web/wasm';
import type { Failed } from '../worker/asker';
import type { Answer, Question } from './messages';
import modelUrl from './model/yolox-nano.onnx?url';
import { fit, GREY, SIDE, toInput } from './picture';
import { readSeal } from './scores';

const canvas = new OffscreenCanvas(SIDE, SIDE);
const pencil = canvas.getContext('2d', { willReadFrequently: true });
let model: ort.InferenceSession | undefined;

async function open(): Promise<Answer> {
  // More than one needs two headers that GitHub Pages does not send.
  ort.env.wasm.numThreads = 1;
  model = await ort.InferenceSession.create(modelUrl, { executionProviders: ['wasm'] });
  return { answer: 'ready' };
}

async function read(picture: ImageBitmap): Promise<Answer> {
  if (!model || !pencil) throw new Error('The reader is not open');
  const { width, height } = picture;
  const drawn = fit(width, height);
  pencil.fillStyle = `rgb(${String(GREY)} ${String(GREY)} ${String(GREY)})`;
  pencil.fillRect(0, 0, SIDE, SIDE);
  // The camera has no holes, so this one is only seen when there is nothing in the picture.
  pencil.clearRect(0, 0, 1, 1);
  pencil.drawImage(picture, 0, 0, drawn.width, drawn.height);
  picture.close();
  if (pencil.getImageData(0, 0, 1, 1).data[3] === 0)
    return { answer: 'reading', reading: undefined };

  const input = toInput(pencil.getImageData(0, 0, SIDE, SIDE).data);
  const [inputName = '', outputName = ''] = [model.inputNames[0], model.outputNames[0]];
  const outputs = await model.run({
    [inputName]: new ort.Tensor('float32', input, [1, 3, SIDE, SIDE]),
  });
  const numbers = outputs[outputName]?.data;
  if (!(numbers instanceof Float32Array)) throw new Error('The model gave no numbers');
  return { answer: 'reading', reading: readSeal(numbers, width, height) };
}

async function answer(question: Question): Promise<void> {
  let answer: Answer | Failed;
  try {
    answer = question.ask === 'open' ? await open() : await read(question.picture);
  } catch (error) {
    answer = { answer: 'failed', reason: String(error) };
  }
  self.postMessage(answer);
}

self.onmessage = ({ data }: MessageEvent<Question>) => {
  void answer(data);
};
