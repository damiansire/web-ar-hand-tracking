import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { boxOf, type Body, type Point } from '../src/ways/body';
import { burst, COVERED, puffAt } from '../src/ways/smoke';

const program = readFileSync(new URL('../src/ways/smoke.frag', import.meta.url), 'utf8');

/** All the squares of a picture that are inside of something. */
function squares(isInside: (spot: Point) => boolean): Body {
  const all: Point[] = [];
  for (let y = 1 / 54; y < 1; y += 1 / 27) {
    for (let x = 1 / 54; x < 16 / 9; x += 1 / 27) if (isInside({ x, y })) all.push({ x, y });
  }
  return all;
}

const bodies: Record<string, Body> = {
  'somebody at a desk': squares(
    ({ x, y }) => Math.hypot(x - 0.9, y - 0.3) < 0.18 || (y > 0.5 && Math.abs(x - 0.9) < 0.4),
  ),
  'somebody who fills the picture': squares(() => true),
  'somebody far away': squares(({ x, y }) => Math.abs(x - 0.4) < 0.08 && y > 0.6),
};

/** Always the same luck, or this would fail only some times. */
function luck(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

for (const [name, body] of Object.entries(bodies)) {
  test(`the smoke that is painted hides ${name} when they change places`, async ({ page }) => {
    const { hide, fade } = COVERED;
    const { left, right, top, bottom } = boxOf(body);
    const clouds = Array.from({ length: 12 }, (_, i) => {
      const seen = burst(body, 0, luck(i + 1)).flatMap((puff) => {
        const at = puffAt(puff, hide + (fade * (i % 3)) / 2);
        return at ? [{ ...at, depth: puff.depth }] : [];
      });
      return {
        count: seen.length,
        puffs: seen.flatMap(({ x, y, radius, eaten }) => [x, y, radius, eaten]),
        depths: seen.map(({ depth }) => depth),
        // What is painted on the smoke depends on where its middle is.
        middle: [(left + right) / 2 + i * 0.37, (top + bottom) / 2],
      };
    });
    const thinnest = await page.evaluate(
      ({ program, clouds, body }) => {
        const height = 360;
        const width = 640;
        const gl = new OffscreenCanvas(width, height).getContext('webgl2');
        if (!gl) throw new Error('No graphics');
        const all = gl.createProgram();
        const corners = `#version 300 es
          void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4.0 - 1.0, 0, 1); }`;
        for (const [kind, text] of [
          [gl.VERTEX_SHADER, corners],
          [gl.FRAGMENT_SHADER, program],
        ] as const) {
          const shader = gl.createShader(kind);
          if (!shader) throw new Error('No shader');
          gl.shaderSource(shader, text);
          gl.compileShader(shader);
          gl.attachShader(all, shader);
        }
        gl.linkProgram(all);
        gl.useProgram(all);
        const place = (name: string) => gl.getUniformLocation(all, name);
        gl.uniform2f(place('size'), width, height);
        gl.uniform3f(place('light'), 1, 1, 1);
        const pixels = new Uint8Array(width * height * 4);
        let thinnest = 1;
        for (const { count, puffs, depths, middle } of clouds) {
          gl.uniform1i(place('count'), count);
          gl.uniform4fv(place('puffs'), puffs);
          gl.uniform1fv(place('depths'), depths);
          gl.uniform3f(place('cloud'), middle[0] ?? 0, middle[1] ?? 0, 1);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          for (const { x, y } of body) {
            const pixel = (height - 1 - Math.floor(y * height)) * width + Math.floor(x * height);
            thinnest = Math.min(thinnest, (pixels[pixel * 4 + 3] ?? 0) / 255);
          }
        }
        return thinnest;
      },
      { program, clouds, body },
    );
    expect(thinnest).toBeGreaterThan(0.95);
  });
}
