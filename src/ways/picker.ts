import { WAYS, type WayName } from './way';

export interface PickerTexts {
  readonly title: string;
  readonly ways: Readonly<Record<WayName, string>>;
}

/** The choice of how to leave: only one is on. The page and the panel dress it each in its own way. */
export class Picker {
  readonly #root: HTMLFieldSetElement;

  constructor(root: HTMLFieldSetElement, { title, ways }: PickerTexts, way: WayName) {
    this.#root = root;
    const legend = document.createElement('legend');
    legend.textContent = title;
    const choices = WAYS.map((name) => {
      const input = document.createElement('input');
      Object.assign(input, { type: 'radio', name: 'way', value: name });
      const label = document.createElement('label');
      label.append(input, ways[name]);
      return label;
    });
    root.replaceChildren(legend, ...choices);
    this.way = way;
  }

  get way(): WayName {
    return WAYS.find((name) => this.#input(name)?.checked) ?? WAYS[0];
  }

  set way(name: WayName) {
    const input = this.#input(name);
    if (input) input.checked = true;
  }

  set hidden(hidden: boolean) {
    this.#root.hidden = hidden;
  }

  /** Only when a person changes it. */
  onChange(listener: () => void, signal?: AbortSignal): void {
    this.#root.addEventListener('change', listener, signal ? { signal } : {});
  }

  #input(name: WayName): HTMLInputElement | null {
    return this.#root.querySelector<HTMLInputElement>(`input[value="${name}"]`);
  }
}
