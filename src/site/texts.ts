import type { CameraProblem } from './camera';
import type { Result } from './result';

/** What can stop the trial: something of the camera, or the reader of the seal. */
export type Problem = CameraProblem | 'unplugged' | 'reader';

/** Everything the page says. Both languages have the same keys, so a missing one does not compile. */
export interface Texts {
  readonly tab: string;
  readonly status: string;
  readonly title: string;
  readonly lead: string;
  readonly howTitle: string;
  readonly how: readonly string[];
  readonly privacy: string;
  readonly waysTitle: string;
  readonly ways: readonly string[];
  readonly repository: string;
  readonly licenses: string;

  readonly drawing: string;
  readonly start: string;
  readonly again: string;
  readonly giveUp: string;
  readonly copy: string;
  readonly copied: string;

  readonly askingCamera: string;
  readonly startingCamera: string;
  readonly loading: string;
  readonly looking: string;
  readonly holding: string;
  readonly out: string;
  readonly allOut: string;
  readonly allOutNext: string;
  readonly notOut: string;
  readonly notOutNext: string;
  readonly problems: Readonly<Record<Problem, string>>;
  /** The same as `unplugged`, for the result that is copied. */
  readonly cameraOff: string;
  readonly count: (outs: number, wanted: number) => string;
  /** What the person copies and sends to whoever gave them the link. */
  readonly result: (result: Result) => string;
}

export type Language = 'en' | 'es';

export const TEXTS: Readonly<Record<Language, Texts>> = {
  en: {
    tab: 'Vanish from the call',
    status: 'A Chrome extension, in the making',
    title: 'Do the seal.\nLeave the call.',
    lead: 'For Meet, Discord and Teams. You do the seal, you vanish, and the others see your empty room. It cannot be installed yet, but the seal can be tried here.',
    howTitle: 'How to do the seal',
    how: [
      'Join your hands in front of your chest.',
      'Index and middle fingers straight up, touching. Cross the rest.',
      'Hold it for one second, until the circle closes.',
    ],
    privacy: 'Your video does not leave this device. The page saves nothing and sends nothing.',
    waysTitle: 'With the extension, you will leave',
    ways: [
      'in a cloud of smoke, with a log where you were',
      'broken up into crows',
      'swallowed by a spiral',
    ],
    repository: 'The code, on GitHub',
    licenses: 'Work of others',

    drawing: 'Two hands together: index and middle fingers up, the others crossed',
    start: 'Try it with my camera',
    again: 'Try again',
    giveUp: 'I cannot do it',
    copy: 'Copy the result',
    copied: 'Copied',

    askingCamera: 'Let the page use the camera.',
    startingCamera: 'Starting the camera…',
    loading: 'Preparing the reader…',
    looking: 'Do the seal and hold it.',
    holding: 'Hold it…',
    out: 'That is it! Lower your hands and do it again.',
    allOut: 'You have it.',
    allOutNext: 'Tell whoever gave you the link: the result is ready to copy.',
    notOut: 'It did not work this time.',
    notOutNext: 'That helps too. Copy the result and send it to whoever gave you the link.',
    problems: {
      blocked: 'The browser is not letting the page use the camera. Allow it next to the address.',
      missing: 'No camera was found. Connect one and try again.',
      busy: 'The camera did not start. Another program may be using it: close it and try again.',
      unsupported: 'This browser does not give the camera to the page. Try with Chrome.',
      unplugged: 'The camera went off. Check it and try again.',
      reader: 'What reads the seal failed. Check your connection and try again.',
    },
    cameraOff: 'the camera went off',
    count: (outs, wanted) => `${String(outs)} of ${String(wanted)}`,
    result: ({ outs, wanted, reads, browser, error }) =>
      [
        `I tried the seal: it worked ${String(outs)} of ${String(wanted)} times`,
        reads ? `Best score: ${reads.best.toFixed(2)}` : 'Nothing was read',
        reads && `Each reading: ${reads.took.toFixed(0)} ms`,
        browser,
        error && `Error: ${error}`,
      ]
        .filter(Boolean)
        .join('. '),
  },
  es: {
    tab: 'Desaparecé de la llamada',
    status: 'Una extensión de Chrome, en construcción',
    title: 'Hacé el sello.\nAndate de la llamada.',
    lead: 'Para Meet, Discord y Teams. Hacés el sello, desaparecés y los demás ven tu cuarto vacío. Todavía no se puede instalar, pero el sello ya se puede probar acá.',
    howTitle: 'Cómo se hace el sello',
    how: [
      'Juntá las manos delante del pecho.',
      'Índices y mayores rectos hacia arriba, tocándose. Los demás dedos, cruzados.',
      'Sostenelo un segundo, hasta que se cierre el círculo.',
    ],
    privacy: 'Tu video no sale de este dispositivo. La página no guarda ni manda nada.',
    waysTitle: 'Con la extensión te vas a ir',
    ways: [
      'en una nube de humo, con un tronco en tu lugar',
      'deshecho en cuervos',
      'tragado por una espiral',
    ],
    repository: 'El código, en GitHub',
    licenses: 'Trabajo de otros',

    drawing: 'Dos manos juntas: índices y mayores hacia arriba, los demás dedos cruzados',
    start: 'Probar con mi cámara',
    again: 'Probar otra vez',
    giveUp: 'No me sale',
    copy: 'Copiar el resultado',
    copied: 'Copiado',

    askingCamera: 'Dejá que la página use la cámara.',
    startingCamera: 'Prendiendo la cámara…',
    loading: 'Preparando el lector…',
    looking: 'Hacé el sello y sostenelo.',
    holding: 'Sostenelo…',
    out: '¡Salió! Bajá las manos y hacelo de nuevo.',
    allOut: 'Te sale.',
    allOutNext: 'Contale a quien te pasó el link: el resultado está listo para copiar.',
    notOut: 'Esta vez no salió.',
    notOutNext: 'También sirve. Copiá el resultado y mandáselo a quien te pasó el link.',
    problems: {
      blocked:
        'El navegador no deja que la página use la cámara. Permitilo al lado de la dirección.',
      missing: 'No se encontró ninguna cámara. Conectá una y probá otra vez.',
      busy: 'La cámara no arrancó. Puede que la use otro programa: cerralo y probá otra vez.',
      unsupported: 'Este navegador no le da la cámara a la página. Probá con Chrome.',
      unplugged: 'La cámara se apagó. Revisala y probá otra vez.',
      reader: 'Falló el lector del sello. Revisá tu conexión y probá otra vez.',
    },
    cameraOff: 'se apagó la cámara',
    count: (outs, wanted) => `${String(outs)} de ${String(wanted)}`,
    result: ({ outs, wanted, reads, browser, error }) =>
      [
        `Probé el sello: me salió ${String(outs)} de ${String(wanted)} veces`,
        reads
          ? `Mejor puntaje: ${reads.best.toFixed(2).replace('.', ',')}`
          : 'No llegó a leer nada',
        reads && `Cada lectura: ${reads.took.toFixed(0)} ms`,
        browser,
        error && `Error: ${error}`,
      ]
        .filter(Boolean)
        .join('. '),
  },
};

/** The first language of the person that the page speaks, or English. */
export function pickLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const language = tag.toLowerCase().split('-')[0];
    if (language === 'en' || language === 'es') return language;
  }
  return 'en';
}
