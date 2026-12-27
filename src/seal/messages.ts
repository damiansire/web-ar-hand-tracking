import type { Reading } from './scores';

/** What the page asks the worker, one thing at a time. */
export type Question =
  { readonly ask: 'open' } | { readonly ask: 'read'; readonly picture: ImageBitmap };

export type Answer =
  | { readonly answer: 'ready' }
  /** Without a reading, the picture was empty. */
  | { readonly answer: 'reading'; readonly reading: Reading | undefined };
