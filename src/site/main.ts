import { pickLanguage } from '../say/language';
import { Picker } from '../ways/picker';
import { Stage } from './stage';
import { TEXTS } from './texts';
import { runTrial } from './trial';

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
  if (key !== 'how' && key !== 'soon') throw new Error(`texts.ts has no list "${key ?? ''}"`);
  list.replaceChildren(
    ...texts[key].map((text) => {
      const item = document.createElement('li');
      item.textContent = text;
      return item;
    }),
  );
}

const ways = document.querySelector<HTMLFieldSetElement>('.ways');
if (!ways) throw new Error('index.html has no .ways');
const picker = new Picker(ways, { title: texts.waysTitle, ways: texts.ways }, 'smoke');

let off = new AbortController();
const stage = new Stage(texts, {
  start: () => {
    off = new AbortController();
    void runTrial(stage, texts, picker, off.signal);
  },
  off: () => {
    off.abort();
  },
});

function line(key = ''): string {
  const text: unknown = Object.entries(texts).find(([name]) => name === key)?.[1];
  if (typeof text !== 'string') throw new Error(`"${key}" is not a line of texts.ts`);
  return text;
}
