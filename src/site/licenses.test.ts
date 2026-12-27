import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// When this fails, ONNX Runtime was updated: bring the ThirdPartyNotices.txt of that version of its
// repository to public/licenses-onnxruntime.txt, and write the version in public/licenses.txt.
test('the licenses are the ones of the version that is served', () => {
  const lock = JSON.parse(read('../../package-lock.json')) as {
    packages: Record<string, { version: string }>;
  };
  const version = lock.packages['node_modules/onnxruntime-web']?.version ?? 'missing';
  expect(read('./public/licenses.txt')).toContain(`ONNX Runtime Web ${version}\n`);
});
