import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';

/** What the camera sees. */
export interface Seen {
  person: boolean;
  seal: boolean;
  /** As when a phone goes from lying down to standing up. */
  turned: boolean;
  /** Half as wide and half as high. */
  small: boolean;
  /** How far the person is from the middle, in pixels. */
  aside: number;
}

declare global {
  interface Window {
    seen: Seen;
    /** Turns a new camera on. */
    openDrawnCamera: () => MediaStream;
  }
}

export const SKIN = [233, 180, 143];

/** Behind their head. */
export const WALL = [141, 151, 165];

const drawing = readFileSync(new URL('../src/seal/seal.svg', import.meta.url), 'utf8');

/** A camera that sees a drawn person in a drawn room: a picture of a real one never goes in the repository. */
export async function drawCamera(where: Page | BrowserContext): Promise<void> {
  await where.addInitScript(
    ({ hands, skin }) => {
      // The panel of the extension is another window, and has no camera.
      if (window !== top) return;
      window.seen = { person: true, seal: false, turned: false, small: false, aside: 0 };
      const seal = new Image();
      seal.src = `data:image/svg+xml,${encodeURIComponent(hands)}`;
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const pencil = canvas.getContext('2d');
      if (!pencil) throw new Error('No canvas');
      const box = (colour: string, x: number, y: number, width: number, height: number) => {
        pencil.fillStyle = colour;
        pencil.fillRect(x, y, width, height);
      };
      const draw = () => {
        const { person, seal: doesSeal, turned, small, aside } = window.seen;
        const scale = small ? 0.5 : 1;
        const width = (turned ? 720 : 1280) * scale;
        if (canvas.width !== width) {
          canvas.width = width;
          canvas.height = (turned ? 1280 : 720) * scale;
        }
        pencil.setTransform(scale, 0, 0, scale, turned ? -280 * scale : 0, 0);
        box('#8d97a5', 0, 0, 1280, 720);
        box('#dfe8ee', 90, 80, 260, 300);
        for (let shelf = 0; shelf < 4; shelf++) {
          box('#5b4330', 760, 90 + shelf * 140, 460, 16);
          for (let book = 0; book < 11; book++) {
            const height = 70 + ((book * 37 + shelf * 23) % 45);
            const colour = `hsl(${String((book * 67 + shelf * 40) % 360)} 45% 42%)`;
            box(colour, 775 + book * 40, 90 + shelf * 140 - height, 30, height);
          }
        }
        box('#6e3f35', 0, 560, 1280, 160);
        if (!person) return;
        pencil.translate(aside, 0);
        pencil.fillStyle = `rgb(${skin.join(' ')})`;
        pencil.beginPath();
        pencil.ellipse(640, 190, 120, 150, 0, 0, 7);
        pencil.fill();
        pencil.fillStyle = '#46567c';
        pencil.beginPath();
        pencil.roundRect(330, 330, 620, 500, 150);
        pencil.fill();
        if (doesSeal) pencil.drawImage(seal, 415, 270, 450, 412);
      };
      draw();
      setInterval(draw, 50);
      window.openDrawnCamera = () => canvas.captureStream(20);
    },
    { hands: drawing.replace('<svg ', '<svg width="500" height="458" '), skin: SKIN },
  );
}

export const see = (page: Page, seen: Partial<Seen>) =>
  page.evaluate((now) => {
    Object.assign(window.seen, now);
  }, seen);
