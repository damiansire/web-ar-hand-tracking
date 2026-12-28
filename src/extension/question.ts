// Asks if the room is still like in the photo of another day. It is out of the page of the call, which could hide it,
// cover it or draw something else over it: after the answer, the page gets that room.
import { pickLanguage } from '../say/language';
import { find } from './find';
import type { Answered, Question } from './messages';
import { savedPhoto } from './photo';
import { TEXTS } from './texts';

/** Who presses many times in a row did not read this. In milliseconds, without any click. */
const CALM = 700;

const language = pickLanguage(navigator.languages);
const texts = TEXTS[language];
const question = JSON.parse(decodeURIComponent(location.search.slice(1))) as Question;
const [same, retake] = [find('.main', HTMLButtonElement), find('.retake', HTMLButtonElement)];
const image = find('img', HTMLImageElement);
let filling: Animation | undefined;

document.documentElement.lang = language;
document.title = texts.name;
find('.hint', HTMLElement).textContent = texts.isSame;
image.alt = texts.photo;
same.textContent = texts.same;
retake.textContent = texts.retake;

function fill(): void {
  filling?.cancel();
  filling = same.animate({ backgroundSize: ['0 100%', '100% 100%'] }, CALM);
}

async function answer(isSame: boolean): Promise<void> {
  const answered: Answered = { ...question, isSame };
  // The panel may be there no more, and then there is nothing to answer.
  await chrome.runtime.sendMessage(answered).catch(() => undefined);
  close();
}

same.addEventListener('click', () => {
  if (filling?.playState === 'finished') void answer(true);
  else fill();
});
retake.addEventListener('click', () => void answer(false));

// The button of the extension does again what it does. The panel does this too, unless it was taken away.
void chrome.action.setPopup({ tabId: question.tab, popup: '' });
const photo = await savedPhoto(question);
if (photo) {
  image.src = URL.createObjectURL(photo);
  await image.decode();
  fill();
} else {
  // Somebody took it away in the meantime.
  await answer(false);
}
