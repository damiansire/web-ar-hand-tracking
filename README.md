# web-ar-hand-tracking

**Do a hand seal in a video call and vanish. The others see your empty room.**

A Chrome extension for Google Meet, Discord and Microsoft Teams, for people who want to leave a call in a
cloud of smoke. It is in the making: there is nothing to install yet. What exists today is
[a page where you can already vanish](https://damiansire.github.io/web-ar-hand-tracking/), in front of your own
camera: it takes a photo of your empty room, and the seal leaves only the room.

You will hold one seal, both hands together with the index and middle fingers up, and leave in one of three
ways: with a log in your place, broken up into crows, or swallowed by a spiral. The same seal brings you
back.

## What it promises

- **Your video never leaves your computer.** Not the video, not the photo of your room, not the seal.
- **If something fails, the call gets your normal camera.** Never a black picture.

The second one gets its test together with the extension. For the first one, `npm run smoke` already checks
that the page asks nothing from another site, also while it reads the seal and while you vanish.

## Try the code

It needs the version of Node in [`.nvmrc`](.nvmrc).

```bash
npm ci
npm start
```

[`AGENTS.md`](AGENTS.md) has the map and the rules, and [`docs/choices.md`](docs/choices.md) how the seal is
read, how the person is cut out and how the picture will get into the call, with what was measured to decide it.

## Before this

This repository was an augmented reality demo with figures that followed your hand. The product has no name
yet, so it keeps the name of the demo. The demo is complete in the tag
[`hand-tracking-demo`](https://github.com/damiansire/web-ar-hand-tracking/tree/hand-tracking-demo).

## License

[MIT](LICENSE).
