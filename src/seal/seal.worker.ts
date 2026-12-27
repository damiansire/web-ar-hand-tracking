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
  const start = performance.now();
  const { width, height } = picture;
  const drawn = fit(width, height);
  pencil.fillStyle = `rgb(${String(GREY)} ${String(GREY)} ${String(GREY)})`;
  pencil.fillRect(0, 0, SIDE, SIDE);
  pencil.drawImage(picture, 0, 0, drawn.width, drawn.height);
  picture.close();

  const input = toInput(pencil.getImageData(0, 0, SIDE, SIDE).data);
  const [inputName = '', outputName = ''] = [model.inputNames[0], model.outputNames[0]];
  const outputs = await model.run({
    [inputName]: new ort.Tensor('float32', input, [1, 3, SIDE, SIDE]),
  });
  const numbers = outputs[outputName]?.data;
  if (!(numbers instanceof Float32Array)) throw new Error('The model gave no numbers');
  const reading = readSeal(numbers, width, height);
  return { answer: 'reading', reading: { ...reading, took: performance.now() - start } };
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
