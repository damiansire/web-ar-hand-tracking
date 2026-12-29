# What the store asks for

What to fill in the [dashboard](https://chrome.google.com/webstore/devconsole) of the Chrome Web Store, so that what it says and what the extension does are the same. It is not
published yet.

On the day that it is published, `src/site/texts.ts` has to stop saying that it cannot be installed, and the README that it is not in the store. The page is what the button of the extension opens where there is no call, so it also has to
say that a call that was already open has to be loaded again.

The file to upload is a zip with what is inside of `dist-extension`, after `npm run build`. Each upload needs a higher `version` in `src/extension/public/manifest.json`.

## Listing

The name and the short description come from `src/extension/public/_locales`. Category: Just for Fun.

**In English**

> Hold a hand seal for one second in a video call, and vanish. The others see your empty room.
>
> Choose how you leave: in a cloud of smoke that leaves a log in your place, broken up into crows, swallowed by a spiral, taken by a fire, as a statue of sand that falls apart, struck by lightning, or turned into water. The same seal brings you back. Alt+Shift+K does it too, in the tab of the call and without the seal.
>
> It works in Google Meet, Discord and Microsoft Teams, opened in the browser and not in their own programs.
>
> How it works: open the call, or load it again if it was already open, and turn your camera on. A panel next to the call takes a photo of your empty room. That is what the others see while you are gone.
>
> It all happens in your computer, and only the call gets your picture. If something fails, the call gets your normal camera. If your microphone is on, they still hear you.
>
> "Film it" saves a video of how you leave, only you. "Turn off" turns it off for a serious meeting, and the button says so.

**En español**

> Sostené un sello con las manos un segundo en una videollamada y desaparecé. Los demás ven tu cuarto vacío.
>
> Elegí cómo te vas: en una nube de humo que deja un tronco en tu lugar, en una bandada de cuervos, dentro de una espiral, en un fuego que te lleva, como una estatua de arena que se desarma, con un rayo o hecho agua. El mismo sello te trae de vuelta. Alt+Shift+K hace lo mismo, en la pestaña de la llamada y sin el sello.
>
> Anda en Google Meet, Discord y Microsoft Teams, abiertos en el navegador y no en sus programas.
>
> Cómo funciona: abrí la llamada, o recargala si ya estaba abierta, y prendé tu cámara. Un panel al lado de la llamada saca una foto de tu cuarto vacío. Eso es lo que ven los demás mientras no estás.
>
> Todo pasa en tu computadora, y tu imagen va solo a la llamada. Si algo falla, la llamada recibe tu cámara normal. Si tu micrófono está prendido, te siguen escuchando.
>
> «Grabar» guarda un video de cómo te vas, solo con tu imagen. «Apagar» lo apaga para una reunión seria, y el botón lo dice.

## Privacy

| Field                  | What to write                                                                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Single purpose         | It lets a person vanish from their own camera in a video call, and come back, with a hand seal.                                                       |
| `storage`              | Keeps, in this computer, the photo of the empty room, the way of leaving that was chosen, and whether the extension is off.                           |
| Sites that it can read | The camera of a call can only be changed inside of the page of the call: Google Meet, Discord and Microsoft Teams. It does nothing in any other site. |
| Remote code            | No. The models and the WebAssembly that runs them are in the package.                                                                                 |
| Data that it collects  | None. What it looks at does not leave the computer.                                                                                                   |
| Privacy policy         | `https://github.com/damiansire/web-ar-hand-tracking/blob/master/PRIVACY.md`                                                                           |

From January 2027 the store asks for the policy also when nothing is collected ([what it says](https://developer.chrome.com/blog/cws-updates-dec-2026)).

## Pictures

The icon goes in the package. `node src/extension/draw-icons.ts` draws it again from `src/seal/seal.svg`. The store also asks for one to five captures of 1280x800, and a small one of 440x280 is better to have. They are not here,
and whoever is seen in them is a drawing.
