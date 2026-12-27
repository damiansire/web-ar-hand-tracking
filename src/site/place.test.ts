import { expect, test } from 'vitest';
import { placeHands } from './place';

const VIDEO = { width: 1280, height: 720 };

test('the circle goes on the other side, as in a mirror', () => {
  const place = placeHands({ x: 0.25, y: 0.5, size: 0.1 }, VIDEO, { width: 640, height: 360 });
  expect(place).toEqual({ x: 480, y: 180, size: 64 });
});

test('counts the part of the video that is cut', () => {
  // In a square frame of 360, the video measures 640 and loses 140 on each side.
  const place = placeHands({ x: 0.25, y: 0, size: 0.1 }, VIDEO, { width: 360, height: 360 });
  expect(place).toEqual({ x: 340, y: 0, size: 64 });
});
