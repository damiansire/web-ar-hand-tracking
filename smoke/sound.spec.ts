import { expect, test, type Page } from '@playwright/test';
import { build, type Rolldown } from 'vite';
import type { Sounds } from '../src/say/sound';
import { WAYS, type WayName } from '../src/ways/way';

declare global {
  interface Window {
    /** What the page calls when it makes its sounds. */
    said: { Sounds: typeof Sounds };
  }
}

/** The page has it inside, where nobody can call it. */
async function soundsAlone(): Promise<string> {
  const lib = { entry: 'src/say/sound.ts', formats: ['iife' as const], name: 'said' };
  const built = (await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, lib },
  })) as Rolldown.RolldownOutput[];
  return built[0]?.output[0].code ?? '';
}

/** What is heard, in samples from 0 to 1. The computer cuts what is above. */
async function hear(page: Page, way: WayName, leaving: boolean, rate: number): Promise<number[]> {
  await page.goto('about:blank');
  await page.addScriptTag({ content: `${await soundsAlone()};window.said = said;` });
  return page.evaluate(
    async ({ way, leaving, rate }) => {
      const sound = new OfflineAudioContext(1, rate * 4, rate);
      // It makes the same sound as the real one, and gives it instead of playing it.
      window.AudioContext = function () {
        return sound;
      } as unknown as typeof AudioContext;
      // Always the same luck, or this would fail only some times.
      let luck = 7;
      Math.random = () => (luck = (luck * 16_807) % 2_147_483_647) / 2_147_483_647;
      new window.said.Sounds().turn(way, leaving);
      const heard = await sound.startRendering();
      return Array.from(heard.getChannelData(0), Math.abs);
    },
    { way, leaving, rate },
  );
}

const loudest = (heard: number[]) => heard.reduce((most, one) => Math.max(most, one), 0);

for (const way of WAYS) {
  for (const leaving of [true, false]) {
    test(`"${way}" is heard and is not cut when they ${leaving ? 'leave' : 'come back'}`, async ({
      page,
    }) => {
      // The last one is what some headphones without a cable have in a call.
      for (const rate of [48_000, 44_100, 16_000]) {
        const most = loudest(await hear(page, way, leaving, rate));
        expect(most).toBeGreaterThan(0.3);
        expect(most).toBeLessThan(1);
      }
    });
  }
}

test('the smoke opens, and does not crack as a whip', async ({ page }) => {
  const rate = 48_000;
  const heard = await hear(page, 'smoke', false, rate);
  const half = loudest(heard) / 2;
  expect(heard.findIndex((one) => one > half) / rate).toBeGreaterThan(0.02);
});

test('the smoke is as loud with fewer samples', async ({ page }) => {
  const energy = async (rate: number) =>
    (await hear(page, 'smoke', false, rate)).reduce((sum, one) => sum + one ** 2, 0) / rate;
  const decibels = 10 * Math.log10((await energy(16_000)) / (await energy(48_000)));
  expect(Math.abs(decibels)).toBeLessThan(1.5);
});
