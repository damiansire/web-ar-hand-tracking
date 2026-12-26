import { describe, it, expect } from "vitest";
import { Scene, type InstancedMesh } from "three/webgpu";
import { FigureRenderer, type FigureFrameParams } from "./figure-renderer";
import type { NormalizedLandmark } from "../domain/hand-tracking";
import type { Handedness } from "../domain/hand-side";

/**
 * The figure goes behind the hand when the back of the hand faces the camera, and only
 * then. It used to be the other way round with a left hand.
 *
 * The hands are what MediaPipe 0.10.35 gives for its own test photos, with a person who
 * faces the camera: `woman_hands.jpg` (a right and a left palm), `right_hands.jpg` and
 * `left_hands.jpg` (backs). The photos are not mirrored, like the frames of the camera.
 */
interface SeenHand {
  readonly landmarks: NormalizedLandmark[];
  readonly handedness: Handedness;
}
type Point = readonly [x: number, y: number];

function seen(
  side: Handedness["side"],
  score: number,
  points: { wrist: Point; index: Point; middle: Point; pinky: Point },
): SeenHand {
  // The other landmarks do not count for the side of the hand: they go to its centre.
  const at = ([x, y]: Point): NormalizedLandmark => ({ x, y, z: 0 });
  const landmarks = Array.from({ length: 21 }, () => at(points.middle));
  landmarks[0] = at(points.wrist);
  landmarks[5] = at(points.index);
  landmarks[17] = at(points.pinky);
  return { landmarks, handedness: { side, score } };
}

const RIGHT_PALM = seen("Right", 0.96, {
  wrist: [0.466, 0.4],
  index: [0.625, 0.43],
  middle: [0.621, 0.404],
  pinky: [0.578, 0.355],
});
const LEFT_PALM = seen("Left", 0.94, {
  wrist: [0.393, 0.707],
  index: [0.202, 0.728],
  middle: [0.193, 0.701],
  pinky: [0.221, 0.654],
});
const RIGHT_BACK = seen("Right", 0.94, {
  wrist: [0.809, 0.925],
  index: [0.694, 0.571],
  middle: [0.754, 0.546],
  pinky: [0.857, 0.589],
});
const LEFT_BACK = seen("Left", 0.96, {
  wrist: [0.174, 0.93],
  index: [0.3, 0.567],
  middle: [0.24, 0.547],
  pinky: [0.139, 0.591],
});

/** Draws one result of the detector and says if the hand covers the figure. */
function draw(
  renderer: FigureRenderer,
  hands: readonly SeenHand[],
  overrides: Partial<FigureFrameParams> = {},
): boolean {
  renderer.frame(
    {
      // A new array each time, as they arrive from the worker.
      hands: hands.map((hand) => [...hand.landmarks]),
      handedness: hands.map((hand) => hand.handedness),
      figure: "cube",
      mirrored: true,
      sizeScale: 1,
      spin: 0,
      dt: 1 / 60,
      time: 0,
      multiHand: hands.length > 1,
      edgesEnabled: false,
      shadowEnabled: false,
      occlusionEnabled: true,
      ...overrides,
    },
    1280,
    720,
  );
  return (renderer as unknown as { occluderMesh: InstancedMesh }).occluderMesh.visible;
}

function withRenderer(check: (renderer: FigureRenderer) => void): void {
  const renderer = new FigureRenderer(new Scene());
  check(renderer);
  renderer.dispose();
}

describe("FigureRenderer: which side of the hand covers the figure", () => {
  it.each([
    ["right palm", RIGHT_PALM, false],
    ["right back", RIGHT_BACK, true],
    ["left palm", LEFT_PALM, false],
    ["left back", LEFT_BACK, true],
  ])("%s", (_name, hand, covered) => {
    withRenderer((renderer) => {
      expect(draw(renderer, [hand])).toBe(covered);
      // The mirror is only for the screen: it does not turn the hand over.
      expect(draw(renderer, [hand], { mirrored: false })).toBe(covered);
    });
  });

  it.each([
    ["left palm", [LEFT_PALM, RIGHT_BACK], false],
    ["right palm", [RIGHT_PALM, LEFT_BACK], false],
    ["left back", [LEFT_BACK, RIGHT_PALM], true],
    ["right back", [RIGHT_BACK, LEFT_PALM], true],
  ])("both hands at once, %s first", (_name, hands, covered) => {
    withRenderer((renderer) => expect(draw(renderer, hands)).toBe(covered));
  });

  it("when the first hand leaves, the other one is not taken for it", () => {
    withRenderer((renderer) => {
      for (let i = 0; i < 60; i++) draw(renderer, [RIGHT_PALM, LEFT_PALM]);
      expect(draw(renderer, [LEFT_PALM])).toBe(false);
      for (let i = 0; i < 60; i++) draw(renderer, [LEFT_BACK, RIGHT_BACK]);
      expect(draw(renderer, [RIGHT_BACK])).toBe(true);
    });
  });

  it("after another experience, the other hand can be in the same place", () => {
    const leftPalmThere = seen("Left", 0.96, {
      wrist: [0.776, 0.4],
      index: [0.617, 0.43],
      middle: [0.621, 0.404],
      pinky: [0.664, 0.355],
    });
    withRenderer((renderer) => {
      for (let i = 0; i < 60; i++) draw(renderer, [leftPalmThere]);
      renderer.hide();
      expect(draw(renderer, [RIGHT_PALM])).toBe(false);
    });
  });

  it("a hand that stays does not turn over when its label flips for a moment", () => {
    withRenderer((renderer) => {
      for (let i = 0; i < 30; i++) draw(renderer, [LEFT_PALM]);
      const flipped = {
        ...LEFT_PALM,
        handedness: { side: "Right", score: 0.9 },
      } as const;
      for (let i = 0; i < 5; i++) expect(draw(renderer, [flipped])).toBe(false);
    });
  });
});
