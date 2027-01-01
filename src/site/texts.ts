import type { Language } from '../say/language';
import type { CameraMatchTexts } from '../ways/camera-match-picker';
import type { WayName } from '../ways/way';
import type { CameraProblem } from './camera';

/** What can stop the trial: something of the camera, or what reads the seal and cuts the person out. */
export type Problem = CameraProblem | 'unplugged' | 'model';

/** Everything the page says. Both languages have the same keys, so a missing one does not compile. */
export interface Texts {
  readonly tab: string;
  readonly status: string;
  readonly title: string;
  readonly lead: string;
  readonly howTitle: string;
  readonly how: readonly string[];
  readonly privacy: string;
  readonly steps: {
    readonly photo: string;
    readonly confirm: string;
    readonly seal: string;
  };
  readonly previewBadge: string;
  readonly previewHint: string;
  readonly previewVanish: string;
  readonly previewReturn: string;
  readonly tryTitle: string;
  readonly tryLead: string;
  readonly waysTitle: string;
  readonly ways: Readonly<Record<WayName, string>>;
  readonly cameraMatch: CameraMatchTexts;
  readonly repository: string;
  readonly licenses: string;

  readonly drawing: string;
  readonly start: string;
  readonly again: string;
  readonly off: string;

  readonly askingCamera: string;
  readonly startingCamera: string;
  readonly photoFirst: string;
  readonly turned: string;
  readonly takePhoto: string;
  readonly stepOut: string;
  readonly isEmpty: string;
  readonly empty: string;
  readonly retake: string;
  readonly loading: string;
  readonly looking: string;
  readonly holding: string;
  readonly gone: string;
  readonly back: string;
  readonly cameraOff: string;
  readonly problems: Readonly<Record<Problem, string>>;
}

export const TEXTS: Readonly<Record<Language, Texts>> = {
  en: {
    tab: 'Vamoose: vanish from your camera',
    status: 'Vamoose, an extension for Chrome',
    title: 'Do the seal.\nVanish.',
    lead: 'For Meet, Discord and Teams. Not on the store yet, but you can preview every effect and try it live with your camera right here.',
    howTitle: 'How to vanish',
    how: [
      'Step out of the picture. The page takes a photo of your empty room.',
      'Do the seal in front of your chest: hands together, index and middle fingers straight up, the rest crossed.',
      'Hold it for one second, until the circle closes. The same seal brings you back.',
    ],
    privacy:
      'Your video and the photo of your room do not leave this device. The page saves nothing and sends nothing.',
    steps: {
      photo: '1. Empty room',
      confirm: '2. Confirm',
      seal: '3. Do the seal',
    },
    previewBadge: 'Interactive preview',
    previewHint: 'Pick an effect above or hold the seal to try it live.',
    previewVanish: 'Hold 1s to preview',
    previewReturn: 'Hold 1s to come back',
    tryTitle: 'Your turn — live camera',
    tryLead: 'Open your webcam to test the hand seal and vanish in your own room.',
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
    repository: 'The code, on GitHub',
    licenses: 'Work of others',

    drawing: 'Two hands together: index and middle fingers up, the others crossed',
    start: 'Try it with my camera',
    again: 'Open the camera again',
    off: 'Stop the camera',

    askingCamera: 'Let the page use the camera.',
    startingCamera: 'Starting the camera…',
    photoFirst: 'First, a photo of your empty room. You get five seconds to step out.',
    turned: 'The picture turned. Your empty room needs another photo.',
    takePhoto: 'Take the photo',
    stepOut: 'Step out of the picture. A sound says when it is done.',
    isEmpty: 'This is what is seen behind you. Is there nobody in it?',
    empty: 'It is empty',
    retake: 'New photo',
    loading: 'Getting ready…',
    looking: 'Do the seal and hold it.',
    holding: 'Hold it…',
    gone: 'You are gone. Do the seal again to come back.',
    back: 'You are back. Do the seal to leave again.',
    cameraOff: 'The camera is off.',
    problems: {
      blocked: 'The browser is not letting the page use the camera. Allow it next to the address.',
      missing: 'No camera was found. Connect one and try again.',
      busy: 'The camera did not start. Another program may be using it: close it and try again.',
      unsupported: 'This browser does not give the camera to the page. Try with Chrome.',
      unplugged: 'The camera went off. Check it and try again.',
      model:
        'Something the page needs did not arrive, or stopped. Check your connection and try again.',
    },
  },
  es: {
    tab: 'Vamoose: desaparecé de tu cámara',
    status: 'Vamoose, una extensión para Chrome',
    title: 'Hacé el sello.\nDesaparecé.',
    lead: 'Para Meet, Discord y Teams. Todavía no está en la tienda, pero ya podés probar cada efecto y desaparecer en vivo con tu cámara acá mismo.',
    howTitle: 'Cómo se desaparece',
    how: [
      'Salí de cuadro. La página saca una foto de tu cuarto vacío.',
      'Hacé el sello delante del pecho: manos juntas, índices y mayores rectos hacia arriba, los demás dedos cruzados.',
      'Sostenelo un segundo, hasta que se cierre el círculo. Con el mismo sello volvés.',
    ],
    privacy:
      'Tu video y la foto de tu cuarto no salen de este dispositivo. La página no guarda ni manda nada.',
    steps: {
      photo: '1. Cuarto vacío',
      confirm: '2. Confirmar',
      seal: '3. Hacé el sello',
    },
    previewBadge: 'Vista previa interactiva',
    previewHint: 'Elegí un efecto arriba o mantené el sello para verlo en vivo.',
    previewVanish: 'Mantené 1s para probar',
    previewReturn: 'Mantené 1s para volver',
    tryTitle: 'Tu turno — cámara en vivo',
    tryLead: 'Abrí tu cámara para probar el sello y desaparecer en tu propio cuarto.',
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
    repository: 'El código, en GitHub',
    licenses: 'Trabajo de otros',

    drawing: 'Dos manos juntas: índices y mayores hacia arriba, los demás dedos cruzados',
    start: 'Probar con mi cámara',
    again: 'Prender la cámara otra vez',
    off: 'Apagar la cámara',

    askingCamera: 'Dejá que la página use la cámara.',
    startingCamera: 'Prendiendo la cámara…',
    photoFirst: 'Primero, una foto de tu cuarto vacío. Tenés cinco segundos para salir.',
    turned: 'La imagen giró. Hace falta otra foto de tu cuarto vacío.',
    takePhoto: 'Sacar la foto',
    stepOut: 'Salí de cuadro. Un sonido te avisa cuando está.',
    isEmpty: 'Esto es lo que se ve detrás de vos. ¿No quedó nadie?',
    empty: 'Está vacío',
    retake: 'Otra foto',
    loading: 'Preparando todo…',
    looking: 'Hacé el sello y sostenelo.',
    holding: 'Sostenelo…',
    gone: 'Desapareciste. Hacé el sello otra vez para volver.',
    back: 'Volviste. Hacé el sello para irte otra vez.',
    cameraOff: 'La cámara está apagada.',
    problems: {
      blocked:
        'El navegador no deja que la página use la cámara. Permitilo al lado de la dirección.',
      missing: 'No se encontró ninguna cámara. Conectá una y probá otra vez.',
      busy: 'La cámara no arrancó. Puede que la use otro programa: cerralo y probá otra vez.',
      unsupported: 'Este navegador no le da la cámara a la página. Probá con Chrome.',
      unplugged: 'La cámara se apagó. Revisala y probá otra vez.',
      model:
        'Algo que la página necesita no llegó o dejó de andar. Revisá tu conexión y probá otra vez.',
    },
  },
};
