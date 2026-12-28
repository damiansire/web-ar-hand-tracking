import { afterEach, expect, it, vi } from 'vitest';
import { WAYS } from '../ways/way';
import { Sounds } from './sound';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Only what is asked of the browser, without any sound. */
function fakeSound() {
  const sources: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  const part = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node = () => ({
    gain: part(),
    frequency: part(),
    Q: part(),
    connect: (next: unknown) => next,
  });
  const source = () => {
    const made = { ...node(), start: vi.fn(), stop: vi.fn(), addEventListener: vi.fn() };
    sources.push(made);
    return made;
  };
  vi.stubGlobal(
    'AudioContext',
    class {
      readonly currentTime = 0;
      readonly sampleRate = 100;
      createGain = node;
      createBiquadFilter = node;
      createOscillator = source;
      createBufferSource = source;
      createBuffer = () => ({ getChannelData: () => [] });
    },
  );
  return sources;
}

it.each(WAYS)('nothing of "%s" is heard once it is hushed', (way) => {
  const sources = fakeSound();
  const sounds = new Sounds();
  sounds.turn(way, true);
  expect(sources.length).toBeGreaterThan(1);
  for (const { stop } of sources) expect(stop).toHaveBeenCalledTimes(1);

  sounds.hush();
  // Without a time it is now, and what had not started yet never does.
  for (const { stop } of sources) expect(stop).toHaveBeenLastCalledWith();
});
