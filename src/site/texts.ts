/** Everything the page says. Both languages have the same keys, so a missing one does not compile. */
export interface Texts {
  readonly tab: string;
  readonly status: string;
  readonly title: string;
  readonly lead: string;
  readonly ways: readonly string[];
  readonly next: string;
  readonly privacy: string;
  readonly repository: string;
}

export type Language = 'en' | 'es';

export const TEXTS: Readonly<Record<Language, Texts>> = {
  en: {
    tab: 'Vanish from the call',
    status: 'In the making',
    title: 'Do the seal.\nLeave the call.',
    lead: 'A Chrome extension for Meet, Discord and Teams. You join your hands, you vanish, and the others see your empty room. Do it again and you are back.',
    ways: [
      'In a cloud of smoke, with a log where you were',
      'Broken up into crows',
      'Swallowed by a spiral',
    ],
    next: 'First comes a page to try the seal with your own camera. It will be here.',
    privacy: 'Your video will never leave your computer. This page does not use the camera yet.',
    repository: 'The code, on GitHub',
  },
  es: {
    tab: 'Desaparecé de la llamada',
    status: 'En construcción',
    title: 'Hacé el sello.\nAndate de la llamada.',
    lead: 'Una extensión de Chrome para Meet, Discord y Teams. Juntás las manos, desaparecés y los demás ven tu cuarto vacío. Lo repetís y volvés.',
    ways: [
      'En una nube de humo, con un tronco en tu lugar',
      'Deshecho en cuervos',
      'Tragado por una espiral',
    ],
    next: 'Primero llega una página para probar el sello con tu cámara. Va a estar acá.',
    privacy: 'Tu video nunca va a salir de tu computadora. Esta página todavía no usa la cámara.',
    repository: 'El código, en GitHub',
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
