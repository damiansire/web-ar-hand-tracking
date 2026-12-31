import { afterEach, expect, test, vi } from 'vitest';
import { sizeToCut, type Size } from '../room/size';
import type { Pencil } from '../room/vanish';
import { Sand } from './sand';
import grainProgram from './sand-grains.frag?raw';
import program from './sand.frag?raw';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Graphics that paint nothing, and keep what the program is told. */
function fakeGraphics(): Map<string, readonly number[]> {
  const told = new Map<string, readonly number[]>();
  const gl = new Proxy(
    {},
    {
      get: (_, name) => {
        if (name === 'isContextLost') return () => false;
        if (name === 'getUniformLocation') return (_program: unknown, place: string) => place;
        if (!String(name).startsWith('uniform')) return () => ({});
        return (place: string, ...values: number[]) => told.set(place, values);
      },
    },
  );
  const somebody = (_x: number, _y: number, width: number, height: number) => ({
    data: new Uint8ClampedArray(width * height * 4).fill(255),
  });
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      width = 1;
      height = 1;
      getContext = (kind: string) =>
        kind === 'webgl2' ? gl : { drawImage: vi.fn(), getImageData: somebody };
    },
  );
  return told;
}

test.each<Size>([
  { width: 800, height: 600 },
  { width: 1280, height: 800 },
])(
  'the statue is where they are at $width x $height, also if the cut is not as wide',
  async (size) => {
    const told = fakeGraphics();
    const sand = new Sand();
    await sand.open(new AbortController().signal);
    const cut = sizeToCut(size) as ImageBitmap;
    expect(cut.width / cut.height).not.toBeCloseTo(size.width / size.height);
    sand.turn(true, { room: cut, person: cut }, 0);
    sand.paint({ drawImage: vi.fn() } as unknown as Pencil, size, 500);
    expect(told.get('wide')).toEqual([size.width / size.height]);
  },
);

test.each([
  ['sand.frag', program],
  ['sand-grains.frag', grainProgram],
])('each step of %s goes up, or what it gives depends on the graphics', (_, source) => {
  /** A name can be anything, as long as it is the same in both edges. */
  const valueOf = (edge: string) =>
    edge
      .replaceAll(' - ', ' + -')
      .split(' + ')
      .reduce((sum, part) => {
        const product = part.split(' * ').map((one) => (/[a-z]/.test(one) ? 0.3 : Number(one)));
        return sum + product.reduce((all, one) => all * one, 1);
      }, 0);
  const steps = [...source.matchAll(/smoothstep\(([^(),]+), ([^(),]+),/g)];
  expect(steps).toHaveLength(source.split('smoothstep(').length - 1);
  const down = steps.filter(([, from = '', to = '']) => !(valueOf(from) < valueOf(to)));
  expect(down.map(([step]) => step)).toEqual([]);
});
