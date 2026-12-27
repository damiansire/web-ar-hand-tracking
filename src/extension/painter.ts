import type { Size } from '../room/size';
import type { Pencil } from '../room/vanish';

/** Paints a picture and gives its pixels, to send them to the call. */
export class Painter {
  #canvas = new OffscreenCanvas(1, 1);
  #inMemory = false;

  /** Nothing when the graphics stopped in the middle: what is there is empty, and nobody should see it. */
  async paint(
    { width, height }: Size,
    draw: (pencil: Pencil) => void,
  ): Promise<{ data: ArrayBuffer; init: VideoFrameBufferInit } | undefined> {
    const canvas = this.#canvas;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const pencil = canvas.getContext('2d', { willReadFrequently: this.#inMemory });
    if (!pencil) throw new Error('No canvas');
    draw(pencil);
    const frame = new VideoFrame(canvas, { timestamp: 0 });
    const data = new ArrayBuffer(frame.allocationSize({ format: 'RGBA' }));
    try {
      await frame.copyTo(data, { format: 'RGBA' });
    } finally {
      frame.close();
    }
    // The room covers all of it, so a hole is only seen when it was lost.
    if (new Uint8Array(data)[3] === 255) {
      // Without the holes: there is nothing behind the picture of a call.
      return {
        data,
        init: { format: 'RGBX', codedWidth: width, codedHeight: height, timestamp: 0 },
      };
    }
    // Slower, and it does not depend on the graphics.
    this.#canvas = new OffscreenCanvas(1, 1);
    this.#inMemory = true;
    return undefined;
  }
}
