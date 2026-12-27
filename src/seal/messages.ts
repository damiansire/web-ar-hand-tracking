import type { Reading } from './scores';

/** What the page asks the worker, one thing at a time. */
export type Question =
  { readonly ask: 'open' } | { readonly ask: 'read'; readonly picture: ImageBitmap };

export interface TimedReading extends Reading {
  /** How long the model took, in milliseconds. */
  readonly took: number;
}

export type Answer =
  | { readonly answer: 'ready' }
  | { readonly answer: 'reading'; readonly reading: TimedReading }
  | { readonly answer: 'failed'; readonly reason: string };
