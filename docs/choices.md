# Choices

What was compared before writing the extension, what was chosen, and what is still open.

Measured on 2026-12-27, on Windows 11 with an i7-12700H, an Intel Iris Xe and an NVIDIA RTX 3060 Laptop, with
Chrome 159. The Iris Xe stands for the graphics of an ordinary computer; the processor is a fast one, so an ordinary computer will be slower. The videos are public ones and are not here because
they show people.

## Reading the seal: a detector that looks at the picture

The seal is the tiger: both hands together, index and middle fingers up, the rest interlocked. Ten people
held it 20 times in the videos. Twelve more videos, 72 minutes, are people who talk with their hands and
never do it.

| Way to read it                                                                                        | Seals held for one second that it read | Went off alone in 72 minutes |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------- |
| [YOLOX-Nano by Kazuhito00](https://github.com/Kazuhito00/NARUTO-HandSignDetection) (MIT), tiger only  | 14 of 15                               | 0                            |
| **The same, tiger or ram**                                                                            | **15 of 15, from 9 people**            | **0**                        |
| MediaPipe hand points and the classifier of [Sealwork](https://github.com/yogendrarau/sealwork) (MIT) | 10 of 15                               | not measured                 |
| MediaPipe hand points and rules of our own for both hands                                             | 0 of 15                                | not measured                 |

Only 15 of the 20 last long enough to count for one second. With 0.4 seconds, tiger or ram reads the 20, from the ten people, but goes off alone 8 times, and with 0.7 seconds, twice: that is why it asks for one second.

**Why the hand points lose:** with the fingers interlocked, MediaPipe takes the two hands for one. For nine of the ten people it found both in about a third of the pictures at most, and for four of them in none. Sealwork reads 10 anyway because it was also trained with one hand missing. **Why the ram counts:** it is almost the same seal, and one of the ten people does a tiger that the model calls ram.

The rule: it starts at a score of 0.5, holds down to 0.3, forgives up to 250 ms between two good readings if
there was a bad one in the middle, and needs one second. The next seal counts after two bad readings in a row,
more than 250 ms after the last good one: one alone can be a mistake of the model, and would count the same
seal twice. It is in `src/seal/rule.ts`.

**In the browser** the model gives the same: in 200 pictures of those videos, no score moved more than 0.01.
The page itself, with each seal played as its camera, also read 15 of 15. What changes is the time:

| What runs the model, in Chrome                       | Middle time | One in twenty is over | Download, without the model |
| ---------------------------------------------------- | ----------- | --------------------- | --------------------------- |
| **ONNX Runtime Web, on one thread of the processor** | **78 ms**   | **94 ms**             | 15 MB                       |
| The same, on four threads                            | 36 ms       | 38 ms                 | 15 MB                       |
| ONNX Runtime Web with WebGPU, on the RTX 3060        | 13 ms       | 18 ms                 | 29 MB                       |

One thread wins because it works the same everywhere: GitHub Pages cannot send the headers that more threads
need, and WebGPU downloads twice as much and would share the graphics with the drawing. The Iris Xe was not
measured with WebGPU.

**How often it looks:** every 300 ms, and every 100 ms from the first sign of a seal until it is over. So the
second starts to count up to 0.3 seconds after the hands are up. Ten times per second all
the time would keep a thread busy for most of the call. With a third of the readings, the same videos give the
same: 15 of 15, and none alone in 72 minutes. They also do with one every 300 ms the whole time, so a computer
three times slower should still read it, only without forgiving a bad reading in the middle. One that takes more than a second for each reading cannot: the result
that the person copies says how long each one took.

**Limits:**

- The rule was picked with these same videos, and the model may have been trained with some of these people. Both make 15 of 15 look better than it will be.
- None in 72 minutes does not mean never: it still allows up to two or three per hour.
- The page to try the seal, with three people who are not in any video, is what decides.

## Getting the picture into the call

`getUserMedia` is replaced in the page, as [jutsucam](https://github.com/KASOGIT/jutsucam) (MIT) does, with
`MediaStreamTrackProcessor` and `MediaStreamTrackGenerator`. Chrome 159 has both in the page and neither in a
worker, and it does not have `VideoTrackGenerator`, the standard replacement of the second one. So this way is for Chrome and the browsers made from it. Firefox needs another one, and is left for later.

The drawing happens in a worker of the extension, which is another site for the page. Neither a `VideoFrame`
nor an `ImageBitmap` crosses from one to the other: only copied pixels do.

**What we do differently:** jutsucam sends the frames to the extension and back during the whole call. Here
the camera goes through untouched, and the extension only gets the copies it needs to look for the seal. The full trip starts with the seal and ends when the person is back.

| At 1280x720, on the Iris Xe                       | Middle value | One in twenty is over |
| ------------------------------------------------- | ------------ | --------------------- |
| Copy one frame, on the page                       | 1.7 ms       | 2.3 ms                |
| There and back, with a twist and 600 pieces drawn | 21 ms        | 54 ms                 |

**Open:**

- A call at 30 frames per second gives 33 ms to each one, and one trip in twenty takes more than 54. Whether the skipped frames show during an effect is seen with the extension in a real call.
- On the RTX 3060, which was also drawing the desktop, some answers took more than a second. It was measured twice and happened both times. The cause is not known.
- If something fails, the call gets the normal camera. When the person is already gone, that shows somebody who thinks they are out, so a late answer has to be told from a failure: while it is only late, the call keeps the photo of the empty room. How long is late is decided with the extension in a real call.

## Drawing: WebGL2, without a library

The same scene in WebGL2 and in WebGPU took the same on the Iris Xe: 21 and 22 ms there and back. With no
difference, WebGL2 wins because more computers have it. There is no library because each effect is one or two
full-screen passes and one batch of pieces.

## Open: cutting out the person

It is needed only while the person leaves or comes back: once gone, the call gets the photo of the empty room.
The base is MediaPipe's selfie segmenter, which on four people left pieces of the background around them when
there were plants or pictures behind.

The photo of the empty room can fix that, because what is equal to the photo is not the person. It is decided
in the branch of the empty room, against larger models and with that photo.
