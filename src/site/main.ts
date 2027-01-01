import { pickLanguage } from '../say/language';
import { CameraMatchPicker } from '../ways/camera-match-picker';
import { Picker } from '../ways/picker';
import { DemoPreview } from './preview';
import { Stage } from './stage';
import { TEXTS } from './texts';
import { runTrial } from './trial';
import { WAY_ART } from './way-art';

/** Minimal decorative icons for each step in "How to vanish" (no text nodes so listitem text stays exact). */
const STEP_ART: readonly string[] = [
  `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 13V9a4 4 0 0 1 4-4h4M27 5h4a4 4 0 0 1 4 4v4M35 27v4a4 4 0 0 1-4 4h-4M13 35H9a4 4 0 0 1-4-4v-4" opacity="0.55"/>
    <circle cx="17" cy="14" r="3.5" stroke-dasharray="2.5 2.5"/>
    <path d="M11 28c0-3.8 2.7-6.5 6-6.5s6 2.7 6 6.5" stroke-dasharray="2.5 2.5"/>
    <path d="M25 20h7m0 0-3-3m3 3-3 3" stroke="#ff6b4a"/>
  </svg>`,
  `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M18 19V7.5a1.8 1.8 0 0 1 3.6 0V19M21.6 19V8.5a1.8 1.8 0 0 1 3.6 0V19" stroke="#ff6b4a"/>
    <path d="M12.5 21.5c0-3.2 2.4-5.5 5.5-5.5h5.5c3.1 0 5.5 2.3 5.5 5.5v4c0 4.5-3.4 8-8 8h-1c-4.6 0-7.5-3.5-7.5-8v-4Z"/>
    <path d="M13 23.5h15M14 27.5h13" opacity="0.65"/>
  </svg>`,
  `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="20" cy="21" r="11" opacity="0.3"/>
    <path d="M20 10a11 11 0 1 1-9.5 5.5" stroke="#ff6b4a" stroke-width="2.6"/>
    <path d="M20 16l1.3 3.2L24.5 20l-3.2 1.3L20 24.5l-1.3-3.2L15.5 20l3.2-.8L20 16Z" fill="currentColor" stroke="none"/>
    <circle cx="10" cy="9" r="1.4" fill="#ff6b4a" stroke="none"/>
    <circle cx="31" cy="11" r="1.2" fill="currentColor" stroke="none" opacity="0.7"/>
  </svg>`,
];

const STEP_KEYS = ['photo', 'seal', 'hold'] as const;

const language = pickLanguage(navigator.languages);
const texts = TEXTS[language];
document.documentElement.lang = language;
document.title = texts.tab;

for (const element of document.querySelectorAll<HTMLElement>('[data-text]')) {
  element.textContent = line(element.dataset['text']);
}
for (const element of document.querySelectorAll<HTMLElement>('[data-label]')) {
  element.ariaLabel = line(element.dataset['label']);
}
for (const list of document.querySelectorAll<HTMLElement>('[data-list]')) {
  const key = list.dataset['list'];
  if (key !== 'how') throw new Error(`texts.ts has no list "${key ?? ''}"`);
  list.replaceChildren(
    ...texts[key].map((text, index) => {
      const item = document.createElement('li');
      item.dataset['howStep'] = STEP_KEYS[index] ?? '';
      const art = document.createElement('span');
      art.className = 'step-art';
      art.ariaHidden = 'true';
      art.innerHTML = STEP_ART[index] ?? '';
      const copy = document.createElement('span');
      copy.className = 'step-copy';
      copy.textContent = text;
      item.append(art, copy);
      return item;
    }),
  );
}

const ways = document.querySelector<HTMLFieldSetElement>('.ways');
if (!ways) throw new Error('index.html has no .ways');
const picker = new Picker(
  ways,
  { title: texts.waysTitle, ways: texts.ways, art: WAY_ART },
  'smoke',
);

const cameraMatchElement = document.querySelector<HTMLDetailsElement>('.camera-match');
if (!cameraMatchElement) throw new Error('index.html has no .camera-match');
const cameraMatch = new CameraMatchPicker(cameraMatchElement, texts.cameraMatch);

let off = new AbortController();
let preview: DemoPreview | undefined;
const stage = new Stage(texts, {
  start: () => {
    preview?.stop();
    preview = undefined;
    off = new AbortController();
    void runTrial(stage, texts, picker, cameraMatch, off.signal);
  },
  off: () => {
    off.abort();
  },
  demoDown: () => {
    preview?.startHold(picker.way);
  },
  demoUp: () => {
    preview?.releaseHold(picker.way);
  },
  demoCancel: () => {
    preview?.cancelHold();
  },
});

stage.setWay(picker.way);
preview = new DemoPreview(stage, cameraMatch, (gone) => {
  stage.setDemoButton(gone ? texts.previewReturn : texts.previewVanish);
});
void preview.mount();

picker.onChange(() => {
  stage.setWay(picker.way);
  if (stage.scene === 'invite') preview?.playWay(picker.way);
});

function line(key = ''): string {
  const text: unknown = Object.entries(texts).find(([name]) => name === key)?.[1];
  if (typeof text !== 'string') throw new Error(`"${key}" is not a line of texts.ts`);
  return text;
}
