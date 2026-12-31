import type { Language } from '../say/language';
import type { CameraMatchTexts } from '../ways/camera-match-picker';
import type { FilmTexts } from './film-button';
import type { WayName } from '../ways/way';

/** Everything the panel says. Both languages have the same keys, so a missing one does not compile. */
export interface Texts extends FilmTexts {
  readonly name: string;
  readonly hide: string;
  readonly turnOff: string;
  /** What is seen over the button of the extension, where only four letters fit, and what it says of itself. */
  readonly off: string;
  readonly isOff: string;
  readonly drawing: string;
  readonly privacy: string;
  readonly waysTitle: string;
  readonly ways: Readonly<Record<WayName, string>>;
  readonly cameraMatch: CameraMatchTexts;

  readonly noCamera: string;
  readonly first: string;
  readonly takePhoto: string;
  readonly stepOut: string;
  readonly isEmpty: string;
  readonly empty: string;
  readonly retake: string;
  readonly kept: string;
  readonly seePhoto: string;
  readonly cannotAsk: string;
  readonly isSame: string;
  readonly same: string;
  readonly forget: string;
  readonly notForgotten: string;
  readonly photo: string;
  readonly now: string;
  readonly turned: string;
  readonly looking: string;
  readonly holding: string;
  readonly gone: string;
  /** The extension does not touch the microphone, and does not know whether it is on. */
  readonly heard: string;
  readonly comeBack: string;
  /** To leave or come back without the seal. */
  readonly keys: (keys: string) => string;
  readonly back: string;
  readonly failed: string;
  readonly again: string;
}

export const TEXTS: Readonly<Record<Language, Texts>> = {
  en: {
    name: 'Vamoose',
    hide: 'Hide',
    turnOff: 'Turn off',
    off: 'OFF',
    isOff: 'Vamoose is off. Press to turn it on.',
    drawing: 'Two hands together: index and middle fingers up, the others crossed',
    privacy:
      'The others see this panel only if you share this tab or your screen. The photo is kept on this computer, and the call sees it only while you are gone.',
    waysTitle: 'How you leave',
    ways: {
      smoke: 'Smoke and a log',
      crows: 'Crows',
      spiral: 'Spiral',
      fire: 'Fire',
      sand: 'Sand',
      lightning: 'Lightning',
      water: 'Water',
    },
    cameraMatch: {
      title: 'Camera match',
      presetTitle: 'Camera quality',
      presets: {
        auto: 'Auto',
        low: 'Low',
        medium: 'Medium',
        high: 'High',
        custom: 'Custom',
      },
      custom: {
        softness: 'Softness',
        grain: 'Grain',
        tone: 'Shadows & light',
        colour: 'Room colour',
      },
    },

    noCamera: 'Turn your camera on in the call, and you will be able to vanish.',
    first: 'To vanish, first a photo of your empty room. You get five seconds to step out.',
    takePhoto: 'Take the photo',
    stepOut: 'Step out of the picture. A sound says when it is done.',
    isEmpty: 'This is what the others will see. Is there nobody in it?',
    empty: 'It is empty',
    retake: 'New photo',
    kept: 'There is a photo of your empty room from another time.',
    seePhoto: 'See the photo',
    cannotAsk: 'Chrome cannot show the photo in this window. Take a new one.',
    isSame: 'Is your room still like in the photo?',
    same: 'It is the same',
    forget: 'Delete the photo',
    notForgotten: 'The photo could not be deleted. A new one takes its place.',
    photo: 'The photo',
    now: 'Now',
    turned: 'The picture has another shape now. Your empty room needs another photo.',
    loading: 'Getting ready…',
    film: 'Film it',
    filmHint:
      'Films only you, as the call sees you, for 30 seconds at most. Without the microphone.',
    stopFilm: 'Stop',
    noFilm: 'Nothing was filmed',
    saveFilm: 'Save the video',
    looking: 'Do the seal and hold it for one second.',
    holding: 'Hold it…',
    gone: 'You are gone. Do the seal again to come back.',
    heard: 'If your microphone is on, they can still hear you.',
    comeBack: 'Come back',
    keys: (keys) => `Or press ${keys} in this tab.`,
    back: 'You are back. Do the seal to leave again.',
    failed: 'Something stopped, and the call sees your camera.',
    again: 'Start again',
  },
  es: {
    name: 'Vamoose',
    hide: 'Esconder',
    turnOff: 'Apagar',
    off: 'OFF',
    isOff: 'Vamoose está apagado. Tocá para prenderlo.',
    drawing: 'Dos manos juntas: índices y mayores hacia arriba, los demás dedos cruzados',
    privacy:
      'Los demás ven este panel solo si compartís esta pestaña o tu pantalla. La foto queda en esta computadora, y la llamada la ve solo mientras no estás.',
    waysTitle: 'Cómo te vas',
    ways: {
      smoke: 'Humo y un tronco',
      crows: 'Cuervos',
      spiral: 'Espiral',
      fire: 'Fuego',
      sand: 'Arena',
      lightning: 'Rayo',
      water: 'Agua',
    },
    cameraMatch: {
      title: 'Ajuste de cámara',
      presetTitle: 'Calidad de cámara',
      presets: {
        auto: 'Auto',
        low: 'Baja',
        medium: 'Media',
        high: 'Alta',
        custom: 'Manual',
      },
      custom: {
        softness: 'Suavidad',
        grain: 'Grano',
        tone: 'Sombras y luz',
        colour: 'Color del cuarto',
      },
    },

    noCamera: 'Prendé tu cámara en la llamada y vas a poder desaparecer.',
    first:
      'Para desaparecer, primero una foto de tu cuarto vacío. Tenés cinco segundos para salir.',
    takePhoto: 'Sacar la foto',
    stepOut: 'Salí de cuadro. Un sonido te avisa cuando está.',
    isEmpty: 'Esto es lo que van a ver los demás. ¿No quedó nadie?',
    empty: 'Está vacío',
    retake: 'Otra foto',
    kept: 'Hay una foto de tu cuarto vacío, de otra vez.',
    seePhoto: 'Ver la foto',
    cannotAsk: 'Chrome no puede mostrar la foto en esta ventana. Sacá otra.',
    isSame: '¿Tu cuarto sigue como en la foto?',
    same: 'Sigue igual',
    forget: 'Borrar la foto',
    notForgotten: 'La foto no se pudo borrar. Una nueva la reemplaza.',
    photo: 'La foto',
    now: 'Ahora',
    turned: 'La imagen ahora tiene otra forma. Hace falta otra foto de tu cuarto vacío.',
    loading: 'Preparando todo…',
    film: 'Grabar',
    filmHint:
      'Graba solo tu imagen, como te ve la llamada, 30 segundos como máximo. Sin el micrófono.',
    stopFilm: 'Parar',
    noFilm: 'No se grabó nada',
    saveFilm: 'Guardar el video',
    looking: 'Hacé el sello y sostenelo un segundo.',
    holding: 'Sostenelo…',
    gone: 'Desapareciste. Hacé el sello otra vez para volver.',
    heard: 'Si tu micrófono está prendido, te siguen escuchando.',
    comeBack: 'Volver',
    keys: (keys) => `O apretá ${keys} en esta pestaña.`,
    back: 'Volviste. Hacé el sello para irte otra vez.',
    failed: 'Algo dejó de andar, y la llamada ve tu cámara.',
    again: 'Empezar de nuevo',
  },
};
