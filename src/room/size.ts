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
