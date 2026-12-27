import { expect, test } from 'vitest';
import { pickLanguage } from './language';

test.each([
  { preferred: ['es-UY', 'en'], language: 'es' },
  { preferred: ['ES'], language: 'es' },
  { preferred: ['ja', 'es-419', 'en'], language: 'es' },
  { preferred: ['en-GB', 'es'], language: 'en' },
  { preferred: ['ja', 'fr'], language: 'en' },
  { preferred: [], language: 'en' },
])('$preferred reads the page in $language', ({ preferred, language }) => {
  expect(pickLanguage(preferred)).toBe(language);
});
