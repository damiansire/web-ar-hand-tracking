# Choices

What was compared before writing the extension, what was chosen, and what is still open.

Measured on 2026-12-27, on Windows 11 with an i7-12700H, an Intel Iris Xe and an NVIDIA RTX 3060 Laptop, with
Chrome 159. The Iris Xe stands for the graphics of an ordinary computer; the processor is a fast one, so an ordinary computer will be slower. The videos are public ones and are not here because
they show people.

## The name: Vamoose

An informal English word for going away in a hurry, which comes from the Spanish "vamos". What goes after it in the store, "vanish from your camera in a call", says what happens: nobody leaves the call, and
they can still be heard.

A name was looked for in the 423,771 addresses that the [Chrome Web Store lists](https://chromewebstore.google.com/sitemap), also in Japanese letters, on GitHub and in the web, on 2026-12-29. Two were dropped because of what was found:

- **Poofed:** [Poof: Vanish on Video Calls](https://chromewebstore.google.com/detail/onoccpelgmddceblikenidmgkbkhldhg) does almost the same.
- **Kawarimi,** which is what ninjas in stories do when they leave a log in their place: there is already a program for video calls with that name, with the same seal, and the word makes people think of one series.

**Limits:** a bus company, a safety plan for families and a finance app are called Vamoose too, and will be found first. There are registered marks with that name for travel publications and for the bus company, and an old one for software is listed as dead; no register was searched. The list of the store
cuts long names, so one that has the word at the end would not be seen.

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
three times slower should still read it, only without forgiving a bad reading in the middle. One that takes more than a second for each reading cannot.

**How it gets the picture:** by copying it from memory to memory. The usual ways ask the graphics card for it, and wait while the card is
busy with something else, as a game or another call. Then so few pictures are read that the seal is not seen to be held. Measured on
2026-12-28 in Chromium 161 with the RTX 3060, while another window kept the card at 100%, from a picture of 1280x720 to one of
416x234 that can be read:

| Way                              | Middle value | One in twenty is over | Longest |
| -------------------------------- | ------------ | --------------------- | ------- |
| `createImageBitmap`, on the card | 105 ms       | 203 ms                | 532 ms  |
| A canvas in memory               | 177 ms       | 238 ms                | 289 ms  |
| `VideoFrame.copyTo`, chosen      | 3 ms         | 7 ms                  | 8 ms    |

In the extension, with a drawn camera and another window that asks the card for more than it can draw, the seal worked 1 of 5 times in 30 seconds,
and after 28. With the copy, 5 of 5, after 3 to 6. With a card that has time left it takes 1.3 to 1.9 seconds with both. It depends on how busy the card
is: in two more runs, with other programs on it, the seal worked without the copy too.

The three pictures are the same, but for 1 of 255 in some colours. With a camera that gives I420, thin lines change more, and the scores of the seal
were almost the same in ten drawn pictures. In the page, each copy stops everything else for 3 ms, and for 20 with a processor four times slower, to be
like a phone. Before, it was under 1 and up to 4. In the extension it is in a worker, and stops nothing. Where the browser cannot copy, the camera
says that its pixels are turned, or Chrome keeps the picture of the page in the graphics card, as one of 1920x1080, it is done as before: copying that one
stopped the page for 46 to 104 ms each time.

**Through the whole extension, with people.** On 2026-12-29, in Chromium 161, the videos were the camera of a page at the address of Meet that sends its own
camera to itself, so what was looked at is what the others would get. In front of the photo of a drawn room:

| What was played                                            | What happened                                           |
| ---------------------------------------------------------- | ------------------------------------------------------- |
| 9 people doing the seal 16 times, in crows or a spiral     | They left 16 times and came back 16 times               |
| The same, while they were gone                             | The others got the room each time that it was looked at |
| The 72 minutes of people who talk with their hands         | Nobody left. The longest false start got to 38%         |
| Somebody doing the seal after 24 minutes of others talking | It worked in 2 of 3                                     |

The one that did not work was when the computer had no memory left: see the limits of [the way into the call](#getting-the-picture-into-the-call). The shortest seal, of 1.05 seconds, is at
the limit: in two other runs it got to 81% and to 91%, and did not count. With two more calls and other heavy programs at the same time, the others took up to 4 seconds.

**Limits:**

- The rule was picked with these same videos, and the model may have been trained with some of these people. Both make 15 of 15 look better than it will be.
- None in 72 minutes does not mean never: it still allows up to two or three per hour.
- Fingers that are crossed can pass for the tiger: it happened for more than one second with one of five people who do it in other public videos.
- With a real camera only one person tried it, on Opera: 3 of 3, with a best score of 0.90. Nobody else is going to before the extension.

## Reading other gestures: the small hand models of MediaPipe

For what should last as long as a gesture does: something in the open right hand, another thing in the open left one, and copies of the
person when they cross their fingers. **Nothing uses it yet.** Only the rule is here, in `src/hands/hand.ts`: it turns the 21 points of a hand
into open, closed or neither, which hand it is, and where its palm is. The models are not in the repository.

Measured on 2026-12-29, on the same computer, in Chrome 159. 108 pictures come from 18 public videos of people who do seals or talk with
their hands, and 120 from [HaGRIDv2](https://github.com/hukenovs/hagrid), where people hold up an open palm or a fist, some of them from across
the room. In the videos, each hand was labelled by looking at it before any model did. In HaGRIDv2, only which hand it is. There are 126 hands that are
clearly open, 55 closed, and 65 that are neither: they point, hold something or are half closed.

| What finds the points                                                                                   | Open, of 126 | Closed, of 55 | Neither, but read as open, of 65 | Wrong hand   | Download |
| ------------------------------------------------------------------------------------------------------- | ------------ | ------------- | -------------------------------- | ------------ | -------- |
| **The small models of MediaPipe (Apache 2.0), with ONNX Runtime Web**                                   | **119**      | **45**        | **7**                            | **4 of 269** | **4 MB** |
| Its full models, the same way                                                                           | 115          | 45            | 8                                | 7 of 268     | 8 MB     |
| [tasks-vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.35, with the full models     | 118          | 46            | 7                                | 3 of 271     | 19 MB    |
| [RTMDet-nano and RTMPose-m](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose), for hands | 112          | 37            | 25                               | does not say | 59 MB    |

The download does not count ONNX Runtime Web. The small and the full models are both in half precision; the small ones in the OpenCV Zoo are not, and are twice as large. The last one ran outside of the browser. The first three are the same but for a few hands, so the smallest wins. It needs no new package, because
ONNX Runtime Web is already here. The model of the seal does not help: it saw no sign in any of the 120 open palms and fists of HaGRIDv2.

**The rule looks at the hand in space.** The model also gives the points as a body, with their depth. A hand is open when the tips of its four
fingers are further from the wrist than their middle joints, by a tenth, and closed when all are nearer, by a tenth. With the same rule on the
flat picture, 28 of the 65 that are neither looked open instead of 5, outside of the browser. RTMPose has no depth, so it only has the flat one.

**Which hand it is** comes from the model, for a picture that is not mirrored. Under 0.8 it is not said, which happened in 17 of 269.

| Time for each picture, in the middle       | To find two hands | To follow each one |
| ------------------------------------------ | ----------------- | ------------------ |
| **Small models, on one thread**            | **91 ms**         | **26 ms**          |
| Full models, on one thread                 | 135 ms            | 45 ms              |
| Small models, with WebGPU, on the RTX 3060 | 47 ms             | 18 ms              |
| The same, with the card at 75% to 85%      | 151 ms            | 56 ms              |
| tasks-vision, on the processor             | 135 ms            | not measured       |
| tasks-vision, on the card at 75% to 85%    | 28 ms             | not measured       |

Reading a seal took 74 ms in the same run. To follow is to look where the hand was in the picture before, without looking for it again. Of 188 looks at a hand that three
people held open for one to six seconds, 187 read it open and as the right one of the two; following it, 184.

**A gesture has to be chosen before.** In the 72 minutes of people who only talk, looking five times per second:

| What was held for one second          | Times | For each minute |
| ------------------------------------- | ----- | --------------- |
| An open hand                          | 326   | 4.5             |
| The same, with the palm to the camera | 139   | 1.9             |
| The same, and with the fingers up     | 67    | 0.9             |

An open hand is in 29% of those pictures. Asking for two seconds halves it, and it is still too much. So a ball of light in the hand cannot wait for its gesture during a call.

**The crossed fingers are not read.** Of five people who do it in other public videos, the small models found both hands in only one. The fingers of one hand cover the other, and two of
the five wear gloves. **And the model of the seal took one of them for the tiger, for more than one second: that person would vanish.** Crossing the arms, with one
fist on each side, is easier: in 21 of 33 people of HaGRIDv2 who were not far away, both hands were found, each on the side of the other. While people talk, that was held for one second
6 times in 72 minutes.

**Nothing leaves the computer** with tasks-vision 0.10.35: it asked no other site in 100 pictures. Its version 1.5.0 tried to: it sends to `odml.pa.googleapis.com`. With ONNX Runtime Web
there is nothing to watch.

**The licenses:** [the card of the models](<https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20(Lite_Full)%20with%20Fairness%20Oct%202021.pdf>) says Apache 2.0, and so does
the [OpenCV Zoo](https://github.com/opencv/opencv_zoo), which has them for ONNX. In half precision they gave the same points in 140 pictures. RTMPose is Apache 2.0 too, but two of the collections it learned from,
FreiHAND and RHD, do not allow a commercial use.

**Limits:**

- The numbers of the rule were picked with these same pictures, so with other people it will read less.
- How many times something else was read as closed was not counted, nor how often people hold one fist while they talk. A gesture with a fist needs both.
- Where the palm is and how large were not measured. A hand that is turned can look much smaller.
- It works up to where a palm is about a thirtieth of the longest side of the picture. All of the 104 hands over 7% were found, and 98 of the 101 between 3.5% and 7%. Most of the 11 that nothing found are of people far away.
- Of the 38 hands that are open but seen from their side, blurred or cut by the edge, 33 were read as open.
- The card of the models leaves out gloves, and hands that hold something or have rings. Rings gave no trouble here.
- Only this computer was measured, and never together with the seal and the drawing. The Iris Xe was not: Chrome took the RTX 3060 also when it was asked for the other one.
- Nobody tried it with their own camera.

## Cutting out the person: with the photo of the empty room

It is needed only while the person leaves or comes back: once gone, all there is to see is the photo of the empty
room. So one good cut is enough, not thirty per second, and there is time to make it: the second that the
seal is held. It starts at the first sign of a seal and is thrown away if the hands go down.

36 people from [PPM-100](https://github.com/ZHKKKe/PPM), whose outline is known, were put by a program in front of
photographs of ten rooms. The photo of the empty room had another light, up to 1 pixel of movement and the noise of a
webcam.

| Way to cut, at one thread                                                                        | Wrong at the outline | People with pieces of the room around | Time   | Download  |
| ------------------------------------------------------------------------------------------------ | -------------------- | ------------------------------------- | ------ | --------- |
| MediaPipe's selfie segmenter (Apache 2.0)                                                        | 18%                  | 22 of 36                              | 3 ms   | 0.5 MB    |
| [Longpipe](https://github.com/sb2702/longpipe), small (MIT)                                      | 14%                  | 8                                     | 13 ms  | 3.6 MB    |
| Longpipe, large                                                                                  | 11%                  | 2                                     | 40 ms  | 14 MB     |
| Longpipe, extra large                                                                            | 9%                   | 2                                     | 117 ms | 29 MB     |
| [MODNet](https://github.com/ZHKKKe/MODNet) (Apache 2.0)                                          | 8%                   | 14                                    | 888 ms | 26 MB     |
| **[BackgroundMattingV2](https://github.com/PeterL1n/BackgroundMattingV2) (MIT), with the photo** | **5%**               | **0**                                 | 283 ms | **10 MB** |

The outline is a band of 12 pixels to each side of where the person ends. The time is outside of the browser.

**It wins because it does not guess.** The others have to know what a person looks like. This one gets the photo
of the empty room too, so a plant or a picture behind somebody is not a question. It also gives the colour of the hair
without the room behind it.

**The model:** `onnx_mobilenetv2_hd.onnx` of its release 1.0.0, with its weights in half precision, which go back to
full precision when it opens. That halves the download, and in the browser the error came out the same to the last
decimal. In 8 bits it was seven times slower.

**In the browser** it runs with the same ONNX Runtime Web, on one thread, so it adds no dependency. At 1280x720, one
cut takes between 0.6 and 1.1 seconds with everything around it. At 960x544 it takes three quarters of that, with a tenth more
of error. With WebGPU this model does not run.

**On the page,** six people who do the seal in public videos were put in front of the photo of a room, with 7% more light,
and played as the camera. The 16 times they left and the 16 they came back, the cut was there when the seal was over.
If it fails, or takes more than 1.5 seconds after the seal, the person leaves anyway: the smoke covers the whole picture, and behind it the photo takes its place.

**The light:** a camera corrects itself when somebody sits down, and the photo of the room would be seen to jump. The
photo takes the light of the moment, measured in squares where the room can be seen. With 15% less light, the
difference with the real room went from 17 to 3, of 255.

**What was left out:** saying that the photo is not of this room anymore. Comparing what can be seen of the room did not
notice half of the times that the camera moved. When it moves, what is seen is the room of the photo, and a button takes another.

**Limits:**

- Nobody was filmed in their own room, with their own empty photo. A real shadow on the wall or a chair that moves was
  not measured.
- No slow computer was tried, only this one with Chrome held to fewer processors, while the computer was busy with other things. With two, a cut took between 1.6 and 2.7 seconds. With one, up to 7, and then the person leaves without a cut.
- One of the six moves their hands during the seal, and its score goes down to 0.24. On the busy computer they sometimes had to do it again.
- If a phone turns, the photo has another shape, and the page asks for a new one.
- Whoever is not in the photo vanishes: with two people in front of the camera, both do.

**Where the eyes are:** some ways of leaving start in them. [YuNet](https://github.com/opencv/opencv_zoo) (MIT) finds them in the picture of the cut, made
smaller, with the same ONNX Runtime Web. It is 0.2 MB and takes 14 ms. In 14 portraits of the public domain, each one near, far and in a standing picture, it found
them in 41 of 42, and in all of those they were on the eyes. Only a face of the cut counts, because a photo on the wall has eyes too. Without them, or without the
model, the person leaves anyway.

## Leaving: a cloud of smoke and a log

**What must not fail is that nobody is seen to change.** The person goes away in less than a tenth of a second, and at
that moment the smoke covers all of them. That is not left to luck: the puffs come out on spots of the body as far from
each other as they can be, and are as large as the largest hole that is left. A test does it 200 times with each of five bodies, from
one far away to one that fills the picture, and another one looks at what the program paints. When they come back, the smoke covers the log too.

**The log lands when it can be seen.** It falls inside the cloud, which opens from the top of the middle, and it jumps
and rocks until it is still. Its light is the one of the photo: how bright, of what colour and from which side.

**Everything is painted by programs,** and there is no picture nor sound to download. The bark of the log is painted once when the
camera starts and the log once each time that somebody leaves. After that it is a picture that moves. At first it was painted
again for each frame, and its program took 3.1 seconds to be ready. Now all of it takes between 0.2 and 0.6 seconds.

| At 1280x720, on the RTX 3060                    | Time      |
| ----------------------------------------------- | --------- |
| To start, when the seal is over                 | 2 to 8 ms |
| The slowest frame of 36 times, at 60 per second | 25 ms     |

**Nobody waits long for it.** It gets ready while the photo is taken. If the graphics are missing or are not ready 10 seconds after the start, the person fades. Whoever asks
their system for less motion also fades, and the log is there without falling, without smoke and without sound.

**Whoever is gone stays gone when the graphics stop.** A browser can start them again at any moment, and then everything that was in
the card is lost: what was painted, and also the photo of the room. So the photo and the log are kept in memory, and the canvas is painted
again as soon as it can. Until then the camera is hidden, and only the colour of the frame is seen. A colour behind the canvas was not enough, because Chrome shows the camera
first: the person was seen in 8 of 8 restarts, for almost half a second. With the camera hidden, nobody was seen in 10 of 10.
This was on the RTX 3060, stopping the graphics on purpose.

After that, Chrome does not give more pictures of the camera with `createImageBitmap`, so they are taken with a canvas, which stops the
page for 3 ms each time and not for 0.9. While the graphics start, some pictures can be empty. They are not read, because they
could look like hands that went down, and the same seal could count twice.

**Limits:**

- The Iris Xe was not measured: Chrome took the RTX 3060 also when it was asked for the other one. What is seen depends on the time and not on how many frames there were, so a slow computer shows fewer of them, and nobody stays half gone.
- Without a graphics card, Chrome says that there are no graphics for it, and the person fades. The browser of the tests does not say so. There one frame took between 40 and 270 ms.
- If the graphics stop, whoever leaves after that fades, without a log.
- The sounds were measured, for how loud they are and how long they take, and heard by nobody yet.

## Leaving: broken up into crows

The eyes light up red, then everything does, and the person turns into crows from the feet to the head. When they come back it is the same from the end, a quarter
faster: the crows come back and put the person together. Then everything is dark for a quarter of a second, as in a blink, and the camera is there. The cut is from
when they did the seal, and with the camera little by little over it there were two of them, one with the hands up. Only one way is on at a time, and the person chooses it. Whoever is gone comes back in the way in which they left,
also if they chose another one in the meantime.

**Nobody is left behind.** The cut is taken apart in 130 pieces, as far from each other as they can be. Each one turns black, opens a hole and lets a crow go. The holes are as
large as the largest gap and one more square, because the edge of the person goes on out of the squares where they were found. A test looks at all the points of five
shapes, 20 times each: when the painting of the person stops, all of them were already missing. A loose hair further away than that fades at the end.

**Nobody turns in the middle.** Who does the seal again while they leave, or asks to come back, waits until the end of it. Before, it was cut off and they were seen to jump.

**The crows leave the picture.** At first they faded in the air, and the near ones looked like ghosts. Now each one flies as far as it needs to be out, and one of each 13 crosses in
front of the camera. The wings are open when they go down and closed when they go up, which is what makes them look like birds.

**Under the red light a crow is not a flash.** Black crows cross it many times in a second, and some people get ill with flashes. The W3C (WCAG 2.3.1) allows three in a second over a quarter of any window of 341x256 in a picture of 1024x768. One is a
change of a tenth of the light of white, and the ones of a saturated red are counted apart. So this red is not a saturated one, and it is so dark that a white wall under it has less than that tenth. The room loses its own colours first, because something
brown would be a saturated red. On 2026-12-29 both turns were painted at that size, 60 times per second, with somebody in the middle and near, in a light room and in a dark one, and with white walls, orange ones and stripes. Each square of 8 pixels had
its own count. A quarter of a window had up to 6.5 red flashes in a second and 4.5 of light. Now it has 0.5 and 1.5. The room and the person are painted red once in each turn, and not in each picture.

**It is painted with the canvas, without WebGL2.** The 24 moments of a beat are painted once, and after that they are pictures that move. The crows are also there for a computer without graphics for the smoke. Measured at the same time, on a busy computer, with the RTX 3060 at 1280x720: 42 to 54 ms
for the middle frame of the crows, and 28 to 64 for the smoke, which takes 20 when the computer is free.

**Limits:**

- Without a cut there is nobody to take apart, so they fade.
- The sounds are made by the browser, and nobody heard them yet.
- The drawn person of the tests has no face, so nothing automatic looks at the eyes in a call.

## Leaving: swallowed by a spiral

The whole picture turns around one eye, and the person is pulled into it, body and all, in long arms that go around. The hole closes and the room swings back into its place. When they come back it is
the same from the end: the hole opens and the spiral gives them back, with the same blink as the crows. It turns around the right eye of the picture, and around the middle of the head when no eyes were found.

One program paints it all from two pictures, the room and the person: for each point it looks for what came there from further away. The person cannot be seen after the hole closes, because from that moment
the program does not paint them. Whoever is cut by the edge of the picture goes on outside of it, or a straight line would be seen where they end.

**The room is blurred along its turn.** What turns is stripes that go by: a shelf of books gave 5.5 flashes in a second to a quarter of a window, and black and white stripes 9, counted on 2026-12-29 in the same way as with the crows. Now what is
nearer to each other than the blur is long is one colour, and the arms turn slower and are less dark. In 36 cases, with somebody in the middle and near, white walls and stripes from 0.08 to 0.6 of the height apart, no quarter has more than 3. With
black and white stripes, a fifth of a window still has more. It takes as long as before. The price is that the room is seen less while it turns.

It needs graphics, as the smoke. Without them, or without a cut, the person fades.

**Limits:**

- It was seen with a drawn person and with the people of the videos, and the sound was heard by nobody.
- The computer was too busy to say how long a frame takes. At the same moment it took between once and twice what the smoke does.
- By a stricter reading, where one quarter of a window can go up and another one down within 50 ms, wide stripes in black and white still give up to 4.5 flashes in a second.

## Leaving: taken by a fire

The fire starts at the floor and goes up through the person. An edge as the one of burning paper, white, yellow and orange, eats them, and behind it there is only the room. The flames go up from the edge, over their head, and
leave embers and a little smoke. When they come back it is not the same from the end: a flare goes up from the floor, becomes a wall of flames, and when the wall goes down they are there.

**It has to look like a trick, and not like somebody who is hurt.** The person is never black nor burnt: they are only lit, until the edge gets to them. It goes through them in one second, and they are still seen through the
flames in front of them.

**The flames are followed back, and not moved up.** With a noise that goes up, everything goes up at once. Here, each point asks where its gas was at 20 moments of the last 0.6 seconds, with a wind that changes, and whether something
was burning there. So the tongues bend, get thin and break off by themselves, and they come out of the shape of the person. The smoke is done in the same way, with a slower wind.

**There is no blink when they come back.** The person, and then the camera, take the place of the room behind the wall of flames, as in the smoke. So the program paints only what goes over the picture, and the light of the
fire is painted under it by the canvas, which makes each colour of the room brighter. A test looks at the numbers of the wall for each millisecond of the change. On 2026-12-29 nothing of the drawn person was seen through it in six pictures, looked at
every 20 ms: in the middle, near, far, to one side, upright and at 640x480.

**No place flashes more than three times in a second,** because some people get ill with more. The W3C (WCAG 2.3.1) counts one when the light of a place goes up and down by a tenth of what white gives, over a quarter of any window of 341x256 in a picture of
1024x768. On 2026-12-29 both ways were painted at that size, 60 times per second, with somebody in the middle and near, in a light room and in a dark one, and also far in the dark one. Each square of 8 pixels had its own count, also when the others changed at another moment, and
then every window was looked at. A quarter of a window had up to 7 in a second, and also of red, which is counted apart. Now none has more than 3, and there is none of red: the flames are longer and change slower, and they go from amber to yellow.

**What is light gets darker while it burns.** A flame is darker than a white wall, and than a face or a white shirt that it lights, so each hole that goes by between two flames is a flash. Leaving, a quarter of a window had 3.5 in a second, and 41% of that window
had more than three, when the W3C lets 25% have them. With flames that only change slower, it still depended on luck. So now what is light loses more of its light, as when a camera closes, until it is almost as dark as the flames. It keeps its colour: cut at white, light
skin lost its red and looked green. Coming back it is not needed, and the photo of the room would be seen on who is already in front of it. Three simpler versions were not enough: one number for all of the room failed with dark furniture next to a white wall, only the room
failed with a face, and a grey wall failed with a white shirt, because the fire lights it and the photo does not have that.

On 2026-12-29 somebody near was counted leaving with twelve lucks, in a white room, a grey one and the light one, with a blue shirt and with a white one: no quarter has more than 3, and at most 20% of a window has more than three. Coming back, in a white room, a grey one
and a white one with dark furniture, it is 3 and 22%.

It needs graphics, as the smoke. Without them, or without a cut, the person fades.

| At 1280x720, on 2026-12-29, one after the other on the same computer | The fire    | The spiral  |
| -------------------------------------------------------------------- | ----------- | ----------- |
| The middle picture, with little else to do                           | 10 to 11 ms | 9 to 10 ms  |
| The same, with other programs at work                                | 25 to 29 ms | 19 to 24 ms |

**Limits:**

- It was seen only with a drawn person, in a light room and in a dark one, and the sound was heard by nobody.
- The flashes were counted with a program of our own and a drawn person, and not with the tools that certify a video.
- Whoever moves out of the shape of their cut before the wall goes down is seen next to the flames a moment before.
- The light of the fire has no shadows: it only gets weaker further away.

## Leaving: a statue of sand

Sand climbs the person in tongues until they are a statue of it, which cracks and falls from the top. What is left is a small dune, and the wind takes it to the nearest side of the picture. It is not dust that flies away from them:
the sand comes, and it has weight. When they come back, the same sand comes along the floor and puts the statue together, which breaks from the middle and falls off them in pieces.

**The statue is their own picture.** What is bright in it comes out and what is dark goes in, between the darkest and the brightest of the person, so who wears black in a dark room is carved too. The light comes from the side where the room has it.

**The grains are one small picture, made once.** After that they only move with the sand that they are in: with other ones in each frame they would blink as an old television. What falls fast is seen as streaks, and slower than it would fall, because nobody can follow
a grain that goes further than its own length from one frame to the next.

**There is no blink when they come back.** Under the statue there is already the camera, and not the cut, so whoever comes out of it is moving. Until the pieces around it fall, the program paints the room over everything else, far from them until about 1.3 seconds, and the person
who is no longer where the cut was is not seen beside the statue.

**The person goes away under the sand.** That happens when it has climbed over all of them, and the statue is a little larger than they are. A test looks at the times of it, and another one at the height, which has to count hair that is too thin to be found.

**No place flashes more than three times in a second,** counted on 2026-12-29 in the same way as in the fire, with somebody in the middle and near, in a light room and in a dark one. Coming back it had 3.5, over up to 31% of the worst window, and the most that the W3C lets be over three is
25%. Most of it came from the single grains that run down, and not from the pieces nor the cracks: each bright one that crosses a dark shirt is a flash. Now they are fewer and darker, and the part of a window over three is 16% at most, leaving, and 15% coming back. In a light room it was counted with three
different lucks, and in a dark one no place gets near.

**The light of the room has a limit in its colour.** The sand takes some of it, and in a room of a strong red it took so much that it was a strong red too. That one is counted apart, and each grain was a flash of it: 4.5 in a second over a quarter of a window, on 2026-12-30. Now it has 1.5 at
most, in front of four reds. What the others take from that light has the same limit.

It is painted in one program, as the spiral, and without graphics or without a cut they fade.

| Middle frame at 1280x720, three times each, one after the other, on a busy computer, 2026-12-29 | Sand        | Spiral      |
| ----------------------------------------------------------------------------------------------- | ----------- | ----------- |
| Leaving                                                                                         | 24 to 31 ms | 24 to 35 ms |
| Coming back                                                                                     | 25 to 36 ms | 24 to 35 ms |

**Limits:**

- It was seen with drawn people only: in the middle, at one side, far away, cut by the edges, upright and in the dark. Nobody saw it yet in a call or with a real camera.
- The sound was measured, for how loud it is and when, and heard by nobody.
- Whoever comes back and has moved an arm out of the statue has it cut at its edge until the pieces around it fall.

## Leaving: struck by lightning

The room gets a little darker and small arcs run over the person, more and more. A bolt comes down through them to the floor, light fills them from the bolt to the sides, and that shape of light is drawn up
along the bolt until it is one line. Sparks and some arcs are left on the floor. Coming back, the arcs draw their outline in the empty place, the bolt lands, and its line opens into the shape of light, which cools down.

**There is one large flash in each turn, and it goes up slowly.** Flashes can make people with photosensitive epilepsy ill, and more than three in a second is the limit of the
[WCAG](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html). So the room loses only a little light before the bolt, less where it is bright: with more, getting dark and
getting light again were flashes of their own. Light fills the person in the same time whether they are far or fill the picture. At first it took much less, and with somebody very near in a dark room all the light went up in 40 ms.
What moves inside of the shape of light does not jump, because it is large. Only the thin lines do.

It was measured on 2026-12-29 on what is painted, with a drawn person in front of grey, dark and white walls: in the middle, near, very near, far and at one side of a wide picture, and in the middle, near and very near
in an upright one. Each picture was made smaller, to 320 by 180, and its relative luminance is the mean of all of it, or of each of 576 squares. The way up was looked at every 5 ms, from the darkest moment
before the bolt to the brightest one, and the flashes 60 times for each second. A flash is going up and down, or down and up, by a tenth or more, with the darker one under 0.8.

| In 48 turns, each with one bolt                                         | Leaving       | Coming back   |
| ----------------------------------------------------------------------- | ------------- | ------------- |
| Flashes of the whole picture, at most                                   | 1             | 1             |
| From a tenth to nine tenths of the way up                               | 130 to 190 ms | 160 to 250 ms |
| What the whole picture loses before the bolt, of a maximum of 1         | 0.06 at most  | 0.06 at most  |
| Squares with three flashes or more in the whole turn, in a wide picture | 7% at most    | 4% at most    |
| The same, in an upright one                                             | 12% at most   | 7% at most    |
| Squares that changed at the same time, in a wide picture                | 90% at most   | 90% at most   |
| The same, in an upright one                                             | 99% at most   | 100% at most  |

So the bolt changes almost all of the picture when somebody is near, once, and the squares that change more times are the ones where the thin lines go by. Another bolt, room or person gives other numbers.
A test works out the light of the whole picture from what the program is given, without a browser, and fails if it goes up in less than 100 ms, if it blinks or if there is another flash.

**The person comes back without a blink.** The camera takes the place of the empty room while the light covers all of them, so what is seen when it cools down is how they are now. A test looks at 25 bolts on seven shapes, and
the light always gets further than the body at that moment.

It is one program, as the spiral, and each picture took less at the same moment: 31 to 32 ms in the middle on a busy computer, and the spiral 39 to 46. The slowest one took 60 to 100 ms, and the slowest of the spiral 59 to 76.
The lines are in a block of the program: outside of one, not every computer with WebGL2 has place for all of them.
It needs graphics. Without them, or without a cut, the person fades.

The crack of the bolt opens in 7 ms. With five different lucks and at three rates, no peak was over 0.87.

**Limits:**

- Most of a bright picture gets lighter with the bolt, above all when it is upright or the person is very near. Nobody with a medical eye looked at it, and measuring it is not a promise for everybody.
- It was seen with a drawn person, not with people, and the sound was heard by nobody.
- Who moved a lot since the seal is seen next to the light of where they were, for a moment.

## Leaving: turned into water

Their picture trembles as if it was seen through water, and they turn into water from the edge to the middle: a statue that is clear, with the lines of their face. Then it
falls, breaks on the lower edge of the picture in a crown of drops, and some drops stay on the glass of the camera until they dry. When they come back, the water comes in along the floor from
both sides, rises in a column and opens into them, and it clears from the middle to the edge.

**Coming back is not the same from the end.** A splash that goes backwards looks like a film that goes backwards.

**It falls as things fall.** Each part of the water, each drop of the crown and each one that is left behind has its whole way decided when they leave, with one gravity for all. So what is
seen depends only on the time: a slow computer shows fewer pictures of the same fall, and a test can look at any moment of it.

**The water is one surface, and not many drops.** How deep it is gets added up in a grid of some 40,000 squares, and one program paints the picture from it: where drops are near they
melt together, and where the water gets thin it breaks. The first grid had the pattern of its parts in it, and the room was seen through it in saw teeth. Now the depth is softened, and
its slope is taken over one whole part to each side.

**What is bent is the real room,** the photo with the light of now, and what is on one side is seen on the other, as through a glass of water. Where a lot of the room fits in one pixel the
program takes a smaller copy of it, or a shelf of books turned into a dust of colours.

**There is no blink when they come back.** While they are a statue, the camera takes the place of the room behind it, and the program paints the room over everything around. Then the water clears from the middle to the
edge, and goes on out of it: what is seen is the camera of now, never the cut, and it is that same picture that still trembles for a moment. With a drawn person who was 40 pixels to one side of their cut, looked at every 40 ms, nobody
was seen twice, and the last pictures were the camera, pixel by pixel.

**What moves fast changes its colour more than its light.** At first, glints and dark edges changed places all the time where the water falls and breaks, and in a light room it flashed 7 times in a second. Flashes can make people with photosensitive epilepsy ill, and the
[WCAG](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html) allows three. Now the light of the water that falls stays near the one of the wall behind it, and nearer the whiter the wall is, so what tells one from the other is its colour. The lines of light stay in their place
while the water runs through them. The dark line of an edge and the light of a lamp can be strong, because they are so thin that they change little of the light that is seen there. Where drops are many, there is less of that lamp.

**What is seen through the water also has a limit.** The waves move the room that is behind them, and each drop took away the edge of what was there and gave it back. With wide stripes in black and white, a quarter of a window had 5 flashes in a second, leaving, and
3.5 coming back. Now the light of the room can only change a little when it is bent, and behind the drops it is almost as sharp as it is, or narrow stripes, as the ones of a blind, had 5 too. On a plain wall the water looks the same.

**Over a strong red it is red.** Water takes the red of the wall away, and the W3C counts apart a strong red that comes and goes. Each drop did it, and also the light that the water throws on the wall: up to 6 flashes of red in a second over a quarter of a window, on 2026-12-30. Now
almost all of that red is given back, as clear water would let it be seen. In front of ten walls and stripes with a red or an orange, with up to four lucks, it has 1.5 at most. It also counts for something red that the water bends over
what is not, and on the light that it throws. What is well under a strong red, as a brown wood or an orange, stays as it was: a first version made the shadows on an orange wall a strong red. How red a wall is, is read from
a blurred copy of it: with the noise of a camera, a brick wall is a strong red in some points and not in the next ones, and the water in front of it had a grain.

| In the worst window, in any second, on 2026-12-29             | Before, leaving | Before, coming back | Now, leaving | Now, coming back |
| ------------------------------------------------------------- | --------------- | ------------------- | ------------ | ---------------- |
| Flashes of a quarter of it, in a light room                   | 7               | 4.5                 | 2.5          | 2                |
| The same, in a dark room                                      | 3               | 2                   | 1            | 0.5              |
| The same, in a white room                                     | not counted     | not counted         | 2.5          | 1.5              |
| The same, with wide stripes in black and white                | not counted     | not counted         | 2.5          | 1.5              |
| How much of it flashes more than three times, in a light room | 95%             | 63%                 | 11%          | 2%               |

It was counted on what is painted at 1024x768, 60 times for each second, with a drawn person in the middle and another one very near. Each square of 8 pixels has its own flashes, which is the strict way to read the rule: up and down by a tenth of the light of white, with the darker one
under 0.8. The window is 344x256, and the limit is a quarter of it with more than three. Now it was also counted with two different lucks. The most is what the table has. It was counted with a program of our own, and not with the tools that certify a video.

It needs graphics, as the spiral. Without them, or without a cut, the person fades.

| At 1280x720, on 2026-12-29, one after the other on the same computer | The water   | The spiral  |
| -------------------------------------------------------------------- | ----------- | ----------- |
| The middle picture                                                   | 16 to 17 ms | 13 ms       |
| The same, with more programs at work                                 | 27 to 29 ms | 27 to 28 ms |
| To start, when the seal is over                                      | 30 to 56 ms | 11 to 26 ms |

**Limits:**

- It was seen with a drawn person, in the middle, to one side, upright and so close that the head is out of the picture. With people, not yet.
- In front of a plain wall there is little to bend, and the water is seen by its edge, its lights and its colour.
- Whoever moved out of the shape of their cut is seen there only when the water clears at that edge.
- In front of a wall of a strong red, the water is seen only by its edge, its lights and its drops.
- The sound was measured, and heard by nobody.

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

**Each track of the call has its own camera.** When the call copies a track, the camera is copied too, as the browser does. So each copy
has its own size, and stopping a track turns its camera off at once. With one camera for all, a small copy made the others small, and asking
for the camera again right after stopping it gave the size of before.

**What the call can notice:** each picture goes through the page, so while the page is too busy to answer, the others see a picture that does not move.
With the page stopped for 3 seconds, they got 2 pictures instead of 60. The camera does not tell the call that it was covered with its own switch, nor
gives `stats`, and a photo with `ImageCapture` fails. If the browser refuses a picture, that track cannot go on: it ends, the call is told, and the
next time that the call opens the camera it starts again.

**The first minute, and only with a camera that a page draws.** The time of its pictures starts at 0, and the one of a real camera is the clock of the computer. When the time of a picture that came through a page is within one minute of that clock, Chrome 161 takes both for the same. With a drawn camera that opened in the
first minute after the computer started, that is wrong: when the clock gets to one minute, the time of the pictures goes back, and the connection throws them away until it is over. Then the others see one picture that does not move, for less than a minute. It was seen on 2026-12-30 in the tests with a drawn camera: in 4
machines of GitHub of 4 that had been on for less than a minute, and in none of 28 that were older or waited for it. So the tests wait for that minute. By the code of Chrome, it does not happen with a real camera.

**Each cover is a picture of its own.** While somebody is gone and nothing moves, the call gets the same cover again and again, with the time of now. From Chrome 161 on, the connection reads another time, which all the copies of a picture share, and sends nothing that is not newer. Who was already there kept seeing
the empty room, but whoever joined then saw nothing. It was seen on 2026-12-30 in Chromium 161 with the camera that Chrome makes up, which has the clock of the computer as the real ones: 0 pictures in 12 seconds, in 3 machines of 3. Now each cover also says how long it lasts, and Chrome takes it for another picture:
whoever joins sees it in 0.3 seconds. With a camera that a page draws it does not happen, and almost all the tests have one.

**Up to Chrome 160 the covers get uneven times.** The connection gives them steps of 25 ms and then one of 325, over and over. On 2026-12-30 it was measured how that is seen on the other side, with Chromium 160 in 8 machines of GitHub without a graphics card, during 4 seconds of each thing, 6 times in each machine:

| Mean of the 8 machines                           | With the duration | Without it |
| ------------------------------------------------ | ----------------- | ---------- |
| Pauses of more than 120 ms, leaving              | 4.4               | 4.1        |
| The same, coming back                            | 4.9               | 4.8        |
| Pictures that arrive while they are gone, in 4 s | 60                | 78         |

In 2 machines with Chromium 161, which gives them even times, there were 4.2 pauses leaving and 2.7 coming back. So it is hardly seen, and nothing was changed for it. The duration costs some pictures there, but only while the same one is shown.

**Who does what.** In the page of the call there is only what cannot be anywhere else: it copies a picture when it is asked for one, and
shows the last cover instead of the camera while there is one. All that is slow is in a worker of the extension. When nothing
moves, the call keeps the last cover and nobody paints: only the seal is looked for. The panel is a frame of the
extension, so the page of the call cannot read what is in it. It can see how high it is, and guess from that what it is asking.
It can also hide it, and get a click that was for something else. With a photo from another day, that click would give the page a room that it may have
never seen, also without permission for the camera. So that is not asked in the panel, but in a window that hangs from the button of the extension: no page
can draw there. First it was asked in the panel, and a click counted only if the browser said that the panel was seen. It also says so of a panel under a
mask of CSS, or under the outline of its own frame. The window can still open under a pointer that presses many times in a row, so a click counts after 0.7
seconds without another one, and the button fills up while they go by.

**What a script inside the page of the call can still do:** it already has the camera, so it can show the person while the panel says that they
are gone, or stop the extension. If the person also shares their whole screen, it can see the photo of another day while the window asks about it. After "It is the same", it can draw a
seal of its own and get the room of the photo. The photo itself is out of its reach, also for the script of the extension that is in the page. That needs Chrome 140, and so does the extension: before it, what is saved
in `storage.local` cannot be kept away from that script, and asking for it stopped the one that answers to the button.

**Late is 20 seconds.** The engine gives 15 to its own workers, and says goodbye when it gives up: the camera comes back at once. The 20 are for when it
could not say it, because it hangs or is not there anymore, and for when no picture of the camera can be read, or reading one never ends, because then no seal would bring them back. They count also before the camera is covered: the panel says that somebody is gone a moment before. Then the page of the call tells the panel, which comes back if it was hidden. If what stopped is the panel itself, nobody can say it. Every 5 seconds it says that it is there, so being slow does not count as being gone. Chrome does not tell who has the other end of a port. The time that
a computer sleeps does not count, nor the one with the camera off. Whoever is gone also stays gone when the call opens the camera again.
Removing the extension in the middle of a call does not bring the camera back: its panel goes on until the page closes.

Measured in Chromium 161 with the RTX 3060, at 1280x720 and with a drawn camera of 20 frames per second, in a page that sends the video to itself:

| While they leave                               | Middle value | One in twenty is over |
| ---------------------------------------------- | ------------ | --------------------- |
| From the copy of a picture until it is painted | 20 ms        | 40 ms                 |
| Pictures of the camera that got their painting | all of them  |                       |

The first one took 230 ms, and until then the call sees the camera. The graphics were stopped on purpose twice, during the smoke and after it:
no picture of the call had the face, and none was black. With the call in a tab that nobody looks at, whoever was gone was still gone after 45 seconds, and
the seal brought them back from there. That was in Chromium without a window, and with a drawn person as the video of the camera.

**Limits:**

- Nobody tried it in a call with other people. On the real pages, without an account and with the camera that Chrome makes up, the panel opens, takes the
  photo and gets to look for the seal: in the page of Meet that says that a call does not exist, and in the first page of Discord and of each address of
  Teams. The Teams for work goes on to ask for an account, so that jump was stopped to see it. The test versions of Discord (`ptb` and `canary`) and the
  Teams of governments have other addresses, and the extension is not in them. The author of [jutsucam](https://github.com/KASOGIT/jutsucam) says that the
  same way in works in real calls of all of them.
- A camera of 30 frames gives 33 ms to each one, so some are going to be skipped while they leave.
- On the RTX 3060, which was also drawing the desktop, some answers took more than a second when the way into the call was measured, and in one of 16 runs one
  reading of the seal took 10 seconds. That was before copying the picture from memory. A busy graphics card gives times like those, but nobody saw what it was doing then.
- Once, with five browsers at work on this computer, the page of a call grew to 9 GB and Chrome's process for the graphics to 12, until the computer had no memory left. It did not
  happen in 14 more calls, also with the same programs and the graphics card over 90%: there the page went up to 575 MB for some seconds and came back to 150. The camera of that call was a canvas that played a
  video, which a real camera is not, but nobody could prove that it was to blame.
- What is painted still needs the graphics card: when it is busy with something else, leaving and coming back are slower and less smooth.
- The sound of the log is heard by the person from their own speakers, and nobody checked that the microphone does not send it to the call.
- If the shape of the picture changes when somebody is gone, the room is seen with the shape of before until they come back.

## The film of how they leave

"Film it" keeps what the call sees of the person, for 30 seconds at most, with the sound of how they leave. Neither the others nor the microphone are in it: the camera is the only thing of the call that
goes through the extension. The film stays in memory until there is another one or the panel goes away, and saving it takes it to the downloads of the browser. It is made in the page of the call, where the pictures already are.
If the engine stops or all is turned off in the middle, the film ends there, and it can be saved once they start again: until then the page of the call keeps it. A film that already ended goes away with the panel.

It is an MP4 with H.264 and AAC, which is what phones and social networks take, and Chrome makes it without a library. Four things of Chrome had to be avoided:

- When the size of the picture changes, it stops filming without a word. The room is painted at another size than some cameras, so all the pictures get the size of the first one.
- A camera that is turned says in each picture how to see it, and the film keeps what the first one says for all of it. The room is painted as it is seen, so it came out upside down. Now the pictures of that camera are painted too.
- The first film of a browser had no picture for the first 2.5 seconds, while it got ready to compress. Asking it before whether it can do it is enough: it answers when it is ready. Until then the button says so.
- A sound track that is silent because nothing plays gives nothing at all, and the first sound went to the very beginning of the film, which lost as much of its picture. So something that nobody hears plays from the start.

**Limits:** it was made with a drawn person, on Windows. What the browser cannot do in another system, it does with Opus or as a WebM.

## Turning it off

For a serious meeting it has to be off, and it has to be known without opening anything. "Turn off" takes the panel away and gives the call its camera, in every tab. It stays off when the browser is
opened again, and the button of the extension says OFF. Pressing it starts again in that call, with the camera that is already on. In the other calls that were open, it starts when the button is pressed there.
The panel does not offer to turn it off to whoever is gone, because they would be seen. If it is turned off in another call, they stay gone until they come back.

The camera goes through the extension also when it is off: the page of the call takes its way of opening the camera at the very beginning, before it can be known. Nothing looks at the pictures.
If it cannot be known whether it is off, it is off. Where there is no call, the button turns it on and nothing else. After a failure, "Start again" turns it on too.

## The page in Safari

On 2026-12-29 the page was opened in WebKit 27.2, the engine of Safari, on a Mac of GitHub and with a drawn camera. The models arrive, the photo is taken, the seal is read, and the drawn person leaves and comes back, also
broken up into crows. That Mac has no graphics, so nobody saw the smoke nor the spiral there: the person fades, which is what has to happen.

**Limits:** nobody tried it in Safari itself, with a real camera, nor on an iPhone. The extension is not for Safari, which does not have what puts the picture into the call.

## Drawing: WebGL2, without a library

The same scene in WebGL2 and in WebGPU took the same on the Iris Xe: 21 and 22 ms there and back. With no
difference, WebGL2 wins because more computers have it. There is no library because each effect is a few
full-screen passes. The log and its shadow only move, and the canvas does that by itself.
