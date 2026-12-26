import { pickLanguage, TEXTS, type Texts } from './texts';

const language = pickLanguage(navigator.languages);
const texts = TEXTS[language];
document.documentElement.lang = language;
document.title = texts.tab;

for (const element of document.querySelectorAll<HTMLElement>('[data-text]')) {
  const key = element.dataset['text'] ?? '';
  if (!isLine(key)) throw new Error(`data-text="${key}" is not a line of texts.ts`);
  element.textContent = texts[key];
}

const ways = document.querySelector('[data-list="ways"]');
if (!ways) throw new Error('index.html has no list for the ways to vanish');
ways.replaceChildren(
  ...texts.ways.map((way) => {
    const item = document.createElement('li');
    item.textContent = way;
    return item;
  }),
);

function isLine(key: string): key is Exclude<keyof Texts, 'ways'> {
  return key !== 'ways' && key in texts;
}
