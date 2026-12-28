import type { Eyes } from './eyes';

/** What the page asks the worker, one thing at a time. */
export type Question =
  | { readonly ask: 'open' }
  /** The photo of the empty room. It stays in the worker until another one comes. */
  | { readonly ask: 'keep'; readonly photo: ImageBitmap }
  | { readonly ask: 'cut'; readonly picture: ImageBitmap };

/** One picture of the camera in two parts. One over the other, they are that picture again. */
export interface Cut {
  /** Only the person, with nothing around. */
  readonly person: ImageBitmap;
  /** The photo of the empty room with the light of this moment. */
  readonly room: ImageBitmap;
  /** When the person looks at the camera, or almost. */
  readonly eyes?: Eyes | undefined;
}

export type Answer =
  | { readonly answer: 'ready' }
  | { readonly answer: 'kept' }
  | { readonly answer: 'cut'; readonly cut: Cut };
