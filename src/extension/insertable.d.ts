// Chrome has these in the page, and the types of the DOM do not.

declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack });
  readonly readable: ReadableStream<VideoFrame>;
}

declare class MediaStreamTrackGenerator extends MediaStreamTrack {
  constructor(init: { kind: 'video' });
  /** It closes each frame that it takes. */
  readonly writable: WritableStream<VideoFrame>;
}
