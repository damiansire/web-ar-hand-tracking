# Vamoose

**Do a hand seal in a video call and vanish. The others see your empty room.**

![Vamoose demo: six AI-generated webcam scenes showing smoke and a log, fire, sand, water, lightning, and crows adapting automatically to different rooms and cameras](docs/demo.webp)

A Chrome extension for people who want to leave a call in a cloud of smoke, as a flock of crows, through a spiral, or in fire, sand, lightning or water. It is in the making. It is for
Google Meet, Discord and Microsoft Teams, opened in the browser and not in their own programs. It is not in the store: you have to
[build it](#try-the-code).
You can also vanish without installing anything, in front of your own camera, on
[its page](https://damiansire.github.io/vamoose/).

It takes a photo of your empty room. Then you hold one seal, both hands together with the index and middle fingers up,
and you are gone in the way that you chose: in a cloud of smoke that leaves a log in your place, broken up into crows, swallowed by a spiral, taken by a fire, as a statue of sand that falls apart, struck by lightning, or turned into water. The same seal brings you back.

Each effect adapts automatically to your room's light and webcam quality, or you can tune Camera match yourself with Auto, Low, Medium, High, or Custom settings.

Alt+Shift+K, in the tab of the call, does the same as the seal, for who cannot do it or does not want to. `chrome://extensions/shortcuts` changes those keys.

"Film it" saves a video of how you leave, with its sound: only you, as the call sees you, without your microphone.

Pressing the button of the extension shows its panel in a call, or hides it. Without a call, it opens the page, to try the seal. "Turn off" in the panel
turns it off for every call, and the button says OFF until you press it.

## What it promises

- **Nothing goes to anybody else.** The seal is read and you are painted in your computer. The call gets what it always gets, your
  camera, and while you are gone, the photo of your room.
- **If something fails, the call gets your normal camera.** Never a black picture.

`npm run smoke` checks both: that neither the page nor the extension asks anything from another site, also while they read
the seal and while you vanish, and that the call goes on with the camera when the extension fails. The extension keeps the photo of
your room in your computer, for the next call, and "Delete the photo" or removing the extension removes it. It does not work in incognito windows, because it would keep the photo.

[`PRIVACY.md`](PRIVACY.md) says it whole.

## Try the code

It needs the version of Node in [`.nvmrc`](.nvmrc).

```bash
npm ci
npm start
```

That is the page. For the extension, run `npm run build`, open `chrome://extensions`, turn on the developer mode and
load the folder `dist-extension` with "Load unpacked". It needs Chrome 140 or newer. Then open a call in Google Meet, Discord or
Microsoft Teams, and turn your camera on. If the call was already open, load it again first.

[`AGENTS.md`](AGENTS.md) has the map and the rules, and [`docs/choices.md`](docs/choices.md) how the seal is
read, how the person is cut out and how the picture gets into the call, with what was measured to decide it.

## Before this

This repository was an augmented reality demo with figures that followed your hand, and it was called `web-ar-hand-tracking`. The demo is complete in the tag
[`hand-tracking-demo`](https://github.com/damiansire/vamoose/tree/hand-tracking-demo).

## License

[MIT](LICENSE).
