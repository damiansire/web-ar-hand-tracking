import { expect, test } from 'vitest';
import manifest from './public/manifest.json';

// Chrome reads each list on its own. With one that lacks a site, the camera goes through there and nobody can vanish.
test('the extension is whole in each site where there are calls', () => {
  const [page, bridge] = manifest.content_scripts.map(({ matches }) => matches);
  const [panel] = manifest.web_accessible_resources.map(({ matches }) => matches);
  expect(bridge).toEqual(page);
  expect(panel).toEqual(page);
});
