// Runs inside the page of the call before its own code, so that what it gets as its camera goes through here.
import { standIn } from './stand-in';
import { Veil } from './veil';

// A page that is not safe for the browser has no cameras.
const cameras = 'MediaDevices' in window ? MediaDevices.prototype : undefined;
const open = Object.getOwnPropertyDescriptor(cameras ?? {}, 'getUserMedia')?.value as
  MediaDevices['getUserMedia'] | undefined;

const veil = new Veil();

// Without them the call keeps its camera as it is.
if (
  cameras &&
  open &&
  'MediaStreamTrackGenerator' in window &&
  'MediaStreamTrackProcessor' in window
) {
  cameras.getUserMedia = async function (constraints) {
    const stream = await open.call(this, constraints);
    for (const camera of stream.getVideoTracks()) {
      const track = standIn(
        camera,
        (frame, camera) => veil.through(frame, camera),
        (camera) => {
          veil.lose(camera);
        },
      );
      if (track === camera) continue;
      // In this order, so that the stream is never empty.
      stream.addTrack(track);
      stream.removeTrack(camera);
      try {
        veil.add(camera);
      } catch (error) {
        console.warn('Nobody can vanish from this call.', error);
      }
    }
    return stream;
  };
  // The one of the browser copies the tracks without asking them, and those copies would not be the camera.
  MediaStream.prototype.clone = function () {
    return new MediaStream(this.getTracks().map((track) => track.clone()));
  };
}
