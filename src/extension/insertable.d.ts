// Chrome has these in the page, and the types of the DOM do not.

interface VideoFrameBufferInit {
  /** What is not copied: it cannot be used after this. */
  transfer?: ArrayBuffer[];
}

declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack });
  readonly readable: ReadableStream<VideoFrame>;
}

declare class MediaStreamTrackGenerator extends MediaStreamTrack {
  constructor(init: { kind: 'video' });
  /** It closes each frame that it takes. */
  readonly writable: WritableStream<VideoFrame>;
}
