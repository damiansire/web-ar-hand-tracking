import { cpSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test as base, type Page } from '@playwright/test';
import { drawCamera } from '../drawn-camera';

/** Under the extension, every camera that was opened, and every copy of one. */
declare global {
  interface Window {
    raw: MediaStreamTrack[];
    join: (constraints?: MediaStreamConstraints) => Promise<MediaStream>;
    call: MediaStream;
  }
}

const EXTENSION = fileURLToPath(new URL('../../dist-extension', import.meta.url));
const page = readFileSync(new URL('./call.html', import.meta.url), 'utf8');

/** A page at the address of the calls that is not there: nothing in these tests goes out to the network. */
export const test = base.extend<{ at: string; isDrawn: boolean; without: string; call: Page }>({
  /** Its address. */
  at: ['https://meet.google.com/a-call', { option: true }],
  /** The camera is a drawing that the test can change, and not the one that the browser makes up. */
  isDrawn: [false, { option: true }],
  /** Files of the extension that are not there, by a part of their name. */
  without: ['', { option: true }],
  call: async ({ locale, at, isDrawn, without }, use, testInfo) => {
    const extension = without ? testInfo.outputPath('extension') : EXTENSION;
    if (without) {
      cpSync(EXTENSION, extension, {
        recursive: true,
        filter: (path) => !basename(path).includes(without),
      });
    }
    const context = await chromium.launchPersistentContext('', {
      // The browser of the other tests does not take extensions.
      channel: 'chromium',
      ...(locale && { locale }),
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    });
    const outside: string[] = [];
    // Not what the extension brings with it, which has another beginning.
    await context.route(/^https?:/, (route) => {
      const url = route.request().url();
      if (url === at) return route.fulfill({ contentType: 'text/html', body: page });
      outside.push(url);
      return route.abort();
    });
    if (isDrawn) await drawCamera(context);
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
        const stream =
          'openDrawnCamera' in window
            ? window.openDrawnCamera()
            : await open.call(this, constraints);
        stream.getVideoTracks().forEach(keep);
        return stream;
      };
    });
    const call = await context.newPage();
    await call.goto(at);
    await use(call);
    await context.close();
    expect(outside).toEqual([]);
  },
});
