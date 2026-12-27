import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test as base, type Page } from '@playwright/test';

/** Under the extension, every camera that was opened, and every copy of one. */
declare global {
  interface Window {
    raw: MediaStreamTrack[];
    join: (constraints?: MediaStreamConstraints) => Promise<MediaStream>;
    call: MediaStream;
  }
}

const EXTENSION = fileURLToPath(new URL('../../dist-extension', import.meta.url));
const CALL = 'https://meet.google.com/a-call';
const page = readFileSync(new URL('./call.html', import.meta.url), 'utf8');

/** A page at the address of the calls that is not there: nothing in these tests goes out to the network. */
export const test = base.extend<{ call: Page }>({
  call: async ({ locale }, use) => {
    const context = await chromium.launchPersistentContext('', {
      // The browser of the other tests does not take extensions.
      channel: 'chromium',
      ...(locale && { locale }),
      args: [
        `--disable-extensions-except=${EXTENSION}`,
        `--load-extension=${EXTENSION}`,
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    });
    const outside: string[] = [];
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url === CALL) return route.fulfill({ contentType: 'text/html', body: page });
      outside.push(url);
      return route.abort();
    });
    await context.addInitScript(() => {
      window.raw = [];
      const keep = (camera: MediaStreamTrack) => {
        window.raw.push(camera);
        const clone = camera.clone.bind(camera);
        camera.clone = () => keep(clone());
        return camera;
      };
      const cameras = MediaDevices.prototype;
      const open = Object.getOwnPropertyDescriptor(cameras, 'getUserMedia')
        ?.value as MediaDevices['getUserMedia'];
      cameras.getUserMedia = async function (constraints) {
        const stream = await open.call(this, constraints);
        stream.getVideoTracks().forEach(keep);
        return stream;
      };
    });
    const call = await context.newPage();
    await call.goto(CALL);
    await use(call);
    await context.close();
    expect(outside).toEqual([]);
  },
});
