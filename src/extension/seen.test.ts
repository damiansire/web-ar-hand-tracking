import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Attention, type Doubt } from './seen';

let button: EventTarget;
let attention: Attention;
/** What the browser says of the panel. */
let see: (isVisible: boolean) => void;
let isLegible: boolean;
let doubt: (detail: number) => Doubt | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IntersectionObserver', function (listener: (entries: object[]) => void) {
    see = (isVisible) => {
      listener([{ isVisible }]);
    };
    return { observe: vi.fn() };
  });
  isLegible = true;
  button = new EventTarget();
  attention = new Attention(
    new EventTarget() as HTMLElement,
    button as HTMLElement,
    () => isLegible,
  );
  attention.start();
  doubt = (detail) => attention.doubt({ detail } as MouseEvent);
});

afterEach(() => {
  attention.stop();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const happen = (type: string, pointerType = 'mouse') =>
  button.dispatchEvent(Object.assign(new Event(type), { pointerType }));

test('a click counts when the panel was seen, and the pointer was on it, for a while', () => {
  happen('pointerenter');
  vi.advanceTimersByTime(5_000);
  expect(doubt(1)).toBe('covered');
  see(true);
  vi.advanceTimersByTime(499);
  expect(doubt(1)).toBe('early');
  vi.advanceTimersByTime(1);
  expect(doubt(1)).toBeUndefined();
  see(false);
  expect(doubt(1)).toBe('covered');
  see(true);
  expect(doubt(1)).toBe('early');
});

test('it does not count when the button gets under the pointer', () => {
  see(true);
  vi.advanceTimersByTime(5_000);
  happen('pointerenter');
  vi.advanceTimersByTime(200);
  expect(doubt(2)).toBe('early');
  happen('pointerleave');
  vi.advanceTimersByTime(5_000);
  happen('pointerenter');
  expect(doubt(1)).toBe('early');
  vi.advanceTimersByTime(500);
  expect(doubt(1)).toBeUndefined();
});

test('it does not count when the panel was too small to be read, also if it grows for the click', () => {
  see(true);
  happen('pointerenter');
  isLegible = false;
  vi.advanceTimersByTime(5_000);
  expect(doubt(1)).toBe('covered');
  isLegible = true;
  expect(doubt(1)).toBe('early');
  vi.advanceTimersByTime(500);
  expect(doubt(1)).toBeUndefined();
});

test('with a finger the first touch does not count, and another one does', () => {
  see(true);
  vi.advanceTimersByTime(5_000);
  happen('pointerenter', 'touch');
  expect(doubt(1)).toBe('early');
  happen('pointerleave', 'touch');
  vi.advanceTimersByTime(500);
  happen('pointerenter', 'touch');
  expect(doubt(1)).toBeUndefined();
});

test('with the keyboard, what counts is for how long it was there', () => {
  see(true);
  vi.advanceTimersByTime(5_000);
  happen('focus');
  expect(doubt(0)).toBe('early');
  vi.advanceTimersByTime(500);
  expect(doubt(0)).toBeUndefined();
});

test('a program that presses for the person needs neither the pointer nor the keyboard', () => {
  expect(doubt(0)).toBe('covered');
  see(true);
  expect(doubt(0)).toBe('early');
  vi.advanceTimersByTime(500);
  expect(doubt(0)).toBeUndefined();
});

test('what was seen before the question does not count', () => {
  see(true);
  happen('pointerenter');
  happen('focus');
  vi.advanceTimersByTime(5_000);
  attention.start();
  expect(doubt(1)).toBe('early');
  expect(doubt(0)).toBe('early');
  vi.advanceTimersByTime(500);
  expect(doubt(1)).toBeUndefined();
  expect(doubt(0)).toBeUndefined();
  // What was not so before is not so now.
  happen('pointerleave');
  attention.start();
  vi.advanceTimersByTime(500);
  expect(doubt(1)).toBe('early');
});
