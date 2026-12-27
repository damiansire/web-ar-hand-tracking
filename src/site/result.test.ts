import { expect, test } from 'vitest';
import { nameBrowser, Tally } from './result';
import { TEXTS } from './texts';

test('keeps how many worked, the best score and the middle time', () => {
  const tally = new Tally();
  tally.add({ fired: false, score: 0.42, took: 30 });
  tally.add({ fired: true, score: 0.91, took: 900 });
  tally.add({ fired: false, score: 0, took: 35 });
  expect(tally.result('Chrome 159, Windows')).toEqual({
    outs: 1,
    wanted: 3,
    reads: { best: 0.91, took: 35 },
    browser: 'Chrome 159, Windows',
  });
});

test('without a reading there is no score and no time', () => {
  expect(new Tally().result('')).toEqual({ outs: 0, wanted: 3, browser: '' });
});

test('the text to copy says it all', () => {
  const browser = 'Chrome 159, Windows';
  const reads = { best: 0.42, took: 35.4 };
  expect(TEXTS.es.result({ outs: 1, wanted: 3, reads, browser })).toBe(
    'Probé el sello: me salió 1 de 3 veces. Mejor puntaje: 0,42. Cada lectura: 35 ms. Chrome 159, Windows',
  );
  expect(TEXTS.en.result({ outs: 0, wanted: 3, browser, error: 'no model' })).toBe(
    'I tried the seal: it worked 0 of 3 times. Nothing was read. Chrome 159, Windows. Error: no model',
  );
});

const LIKE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)';
test.each([
  [`${LIKE} Chrome/159.0.0.0 Safari/537.36`, 'Chrome 159, Windows'],
  [`${LIKE} Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0`, 'Edge 159, Windows'],
  [`${LIKE} Chrome/158.0.0.0 Safari/537.36 OPR/140.0.0.0`, 'Opera 140, Windows'],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0', 'Firefox 150, Linux'],
  [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
    'Safari 26, iPhone',
  ],
  [
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36',
    'Chrome 159, Android',
  ],
  ['something else', ''],
])('%s is %s', (userAgent, name) => {
  expect(nameBrowser(userAgent)).toBe(name);
});
