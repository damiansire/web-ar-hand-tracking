import type { Size } from '../room/size';
import type { WayName } from '../ways/way';

/** One picture of the camera, as it can cross from the page of the call to the extension: only its pixels can. */
export interface Pixels {
  readonly data: ArrayBuffer;
  readonly init: VideoFrameBufferInit;
}

/** What the page of the call gives to the engine, once for each time that it is asked to look. */
export interface Picture extends Pixels {
  readonly say: 'picture';
}

/** What the page of the call says to the engine. */
export type Answer =
  | Picture
  /** From now on it is filmed. */
  | { readonly say: 'filming' }
  /** What was filmed, or nothing when it could not be. */
  | { readonly say: 'film'; readonly film?: { readonly data: ArrayBuffer; readonly type: string } }
  /** The call has its camera as it is, and nothing that the engine paints is seen. */
  | { readonly say: 'bye' };

/** What the engine asks from the page of the call. */
export type Order =
  | { readonly say: 'look' }
  /** The engine is there, even if what it waits for is late. */
  | { readonly say: 'alive' }
  /** From now on the call sees this, until there is another or it is uncovered. */
  | ({ readonly say: 'cover' } & Pixels)
  | { readonly say: 'uncover' }
  /** To film what the call sees, or to stop. */
  | { readonly say: 'film'; readonly isOn: boolean }
  /** They leave or come back now, with sound. */
  | { readonly say: 'loud'; readonly way: WayName; readonly leaving: boolean }
  /** The engine does nothing else, and the call has its camera as it is. */
  | { readonly say: 'bye' };

/** What the panel asks the engine. */
export type Wish =
  /** The end of the page of the call. `calm` is for who asks their system for less motion. */
  | { readonly wish: 'connect'; readonly port: MessagePort; readonly calm: boolean }
  /** Whether the panel wants to see the camera. */
  | { readonly wish: 'preview'; readonly on: boolean }
  /** Nobody can vanish until there is another photo. */
  | { readonly wish: 'stop' }
  | { readonly wish: 'photo' }
  /** The person says that this is their room, with nobody in it. */
  | { readonly wish: 'start'; readonly photo: Blob }
  /** How they leave from the next time on. */
  | { readonly wish: 'way'; readonly way: WayName }
  | { readonly wish: 'film'; readonly isOn: boolean }
  | { readonly wish: 'come back' };

/** What the engine tells the panel. */
export type News =
  | { readonly news: 'preview'; readonly picture: ImageBitmap }
  /** The first picture of the camera is here. Its shape says which photo is of use. */
  | { readonly news: 'camera'; readonly shape: Size }
  | { readonly news: 'photo'; readonly photo: Blob; readonly shape: Size }
  | { readonly news: 'looking' | 'holding' | 'gone' | 'back' }
  /** From 0 to 1, how much of the seal is done. */
  | { readonly news: 'held'; readonly held: number }
  /** They leave or come back now in this way, with its sound. */
  | { readonly news: 'loud'; readonly way: WayName; readonly leaving: boolean }
  /** The camera gives a picture of another shape: the photo is of no use. */
  | { readonly news: 'turned'; readonly shape: Size }
  | { readonly news: 'filming' }
  | { readonly news: 'film'; readonly film: Blob | undefined }
  /** The call has the camera as it is, and the engine does nothing else. */
  | { readonly news: 'failed' };

/** What the page of the call says when it opens a camera and nobody covers it yet, with a port. */
export const HELLO = 'vanish: a camera was opened';

/** What the page of the call hears when the engine stopped without a goodbye. */
export const FAILED = 'vanish: the engine stopped';

/** What the page of the call says when it shows the camera again. The engine may be there no more to tell it. */
export const UNCOVERED = 'vanish: the call has its camera';

/** What the page of the call hears when the person wants to start again, with the camera that is on. */
export const AGAIN = 'vanish: start again';

/** Of the panel, in pixels. */
export const WIDTH = 336;

/** What the panel says to the page where it is. */
export type Frame =
  | { readonly height: number }
  | { readonly hide: true }
  /** It has to be seen, and the call has to have its camera. */
  | { readonly failed: true }
  /** All is off: the call has to have its camera, and the panel goes away. */
  | { readonly off: true }
  | { readonly again: true };
