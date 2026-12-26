/**
 * Which hand of the person is in front of the camera, remembered between results.
 *
 * MediaPipe labels each hand again in each result. The label is right while the hand is
 * seen well, but it flips for some results when the image is dark or noisy, or when the
 * hand is almost edge-on. A hand that stays in view does not change side, so the label
 * of one result is only a vote.
 */
import { WRIST_LANDMARK_INDEX, anchorOf, type NormalizedLandmark } from "./hand-tracking";

export interface Handedness {
  /** Of the person, not of the screen: the detector gets the frames without the mirror. */
  readonly side: "Left" | "Right";
  /** From 0.5 (it could be either) to 1. */
  readonly score: number;
}

/**
 * Half a second of results at 30 per second: longer than the label usually stays
 * flipped, and short enough to correct a hand that came in with the wrong one.
 */
const MAX_VOTES = 15;

export class HandSide {
  private votes = 0; // positive: right
  private lastResult: readonly NormalizedLandmark[] | null = null;
  private x = 0;
  private y = 0;
  private palmLength = 0;

  /** Without votes it is a right hand, the side the occlusion was calibrated with. */
  get isLeft(): boolean {
    return this.votes < 0;
  }

  observe(hand: readonly NormalizedLandmark[], label: Handedness | undefined): void {
    // The scene draws the same result several times: it votes only once.
    if (hand === this.lastResult) return;
    this.lastResult = hand;
    const palm = anchorOf(hand);
    const wrist = hand[WRIST_LANDMARK_INDEX];
    if (!palm || !wrist) return;

    // When one of two hands leaves, the other takes its place in the list from one
    // result to the next. No hand moves more than its own palm in that time.
    const palmLength = Math.hypot(palm.x - wrist.x, palm.y - wrist.y);
    const moved = Math.hypot(palm.x - this.x, palm.y - this.y);
    if (moved > Math.max(palmLength, this.palmLength)) this.votes = 0;
    this.x = palm.x;
    this.y = palm.y;
    this.palmLength = palmLength;

    if (!label) return;
    const weight = 2 * label.score - 1;
    const votes = this.votes + (label.side === "Right" ? weight : -weight);
    this.votes = Math.min(MAX_VOTES, Math.max(-MAX_VOTES, votes));
  }

  /** The hand left: the next one can be the other. */
  forget(): void {
    this.votes = 0;
    this.lastResult = null;
  }
}
