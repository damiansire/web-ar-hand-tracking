interface Size {
  readonly width: number;
  readonly height: number;
}

/**
 * Where to draw the circle of the hands, in pixels of the screen. The video covers its frame, so part of
 * it can be cut, and it is seen as in a mirror.
 */
export function placeHands(
  hands: { readonly x: number; readonly y: number; readonly size: number },
  video: Size,
  frame: Size,
): { x: number; y: number; size: number } {
  const scale = Math.max(frame.width / video.width, frame.height / video.height);
  return {
    x: frame.width / 2 + (0.5 - hands.x) * video.width * scale,
    y: frame.height / 2 + (hands.y - 0.5) * video.height * scale,
    size: hands.size * video.width * scale,
  };
}
