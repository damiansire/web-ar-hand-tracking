import { describe, it, expect } from "vitest";
import { HandSide, type Handedness } from "./hand-side";
import type { NormalizedLandmark } from "./hand-tracking";

const RIGHT: Handedness = { side: "Right", score: 0.95 };
const LEFT: Handedness = { side: "Left", score: 0.95 };

/** A hand with its palm 0.2 long and its centre at `x`. A new array, like each result. */
function handAt(x: number): NormalizedLandmark[] {
  const hand = Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 }));
  hand[0] = { x, y: 0.7, z: 0 };
  return hand;
}

function observe(side: HandSide, label: Handedness | undefined, times: number, x = 0.5) {
  for (let i = 0; i < times; i++) side.observe(handAt(x), label);
}

describe("HandSide", () => {
  it("believes the first label", () => {
    const side = new HandSide();
    observe(side, LEFT, 1);
    expect(side.isLeft).toBe(true);
  });

  it("is a right hand when the detector does not say", () => {
    const side = new HandSide();
    expect(side.isLeft).toBe(false);
    observe(side, undefined, 1);
    expect(side.isLeft).toBe(false);
  });

  it("keeps the side when some labels flip", () => {
    const side = new HandSide();
    observe(side, LEFT, 30);
    observe(side, RIGHT, 10);
    expect(side.isLeft).toBe(true);
  });

  it("corrects a wrong side in little more than half a second, however long it lasted", () => {
    const side = new HandSide();
    observe(side, LEFT, 300);
    observe(side, RIGHT, 17);
    expect(side.isLeft).toBe(false);
  });

  it("a doubtful label counts less than a sure one", () => {
    const side = new HandSide();
    observe(side, LEFT, 2);
    observe(side, { side: "Right", score: 0.55 }, 10);
    expect(side.isLeft).toBe(true);
  });

  it("counts each result once, however many times it is drawn", () => {
    const side = new HandSide();
    observe(side, LEFT, 3);
    const result = handAt(0.5);
    for (let i = 0; i < 60; i++) side.observe(result, RIGHT);
    expect(side.isLeft).toBe(true);
  });

  it("starts again with a hand that is somewhere else", () => {
    const side = new HandSide();
    observe(side, LEFT, 30, 0.2);
    observe(side, RIGHT, 1, 0.8);
    expect(side.isLeft).toBe(false);
  });

  it("starts again after the hand leaves", () => {
    const side = new HandSide();
    observe(side, LEFT, 30);
    side.forget();
    observe(side, RIGHT, 1);
    expect(side.isLeft).toBe(false);
  });

  it("ignores a hand without its landmarks", () => {
    const side = new HandSide();
    side.observe([], LEFT);
    expect(side.isLeft).toBe(false);
  });
});
