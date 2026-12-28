export interface Size {
  readonly width: number;
  readonly height: number;
}

/** With more pixels it takes longer than the seal is held. With fewer, the model stops working. */
const PIXELS = { most: 1280 * 720, fewest: 640 * 360 };

/** The model halves the picture four times. */
const STEP = 16;

/** The size at which a picture is cut: like the one of the camera, inside of what the model can do. */
export function sizeToCut({ width, height }: Size): Size {
  const pixels = Math.min(PIXELS.most, Math.max(PIXELS.fewest, width * height));
  const scale = Math.sqrt(pixels / (width * height));
  const round = (side: number) => Math.round((side * scale) / STEP) * STEP;
  return { width: round(width), height: round(height) };
}

/** Whether two pictures of a camera are as wide for their height. As they are not rounded, they are almost the same. */
export function haveSameRatio(one: Size, other: Size): boolean {
  const ratio = (one.width * other.height) / (one.height * other.width);
  return Math.abs(ratio - 1) <= 0.01;
}

/** Whether a camera sees the same as when a photo was taken. The sides of the photo can be rounded, as here. */
export function hasSameShape(camera: Size, photo: Size): boolean {
  const ratio = (camera.width * photo.height) / (camera.height * photo.width);
  return Math.abs(ratio - 1) <= STEP / Math.min(photo.width, photo.height);
}
