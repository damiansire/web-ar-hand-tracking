import {
  CAMERA_MATCH_PRESETS,
  DEFAULT_CAMERA_MATCH,
  normalizeCameraMatch,
  type CameraMatchCustom,
  type CameraMatchPreset,
  type CameraMatchSettings,
} from './camera-look';

export interface CameraMatchTexts {
  readonly title: string;
  readonly presetTitle: string;
  readonly presets: Readonly<Record<CameraMatchPreset, string>>;
  readonly custom: Readonly<Record<keyof CameraMatchCustom, string>>;
}

const SLIDERS: readonly (keyof CameraMatchCustom)[] = ['softness', 'grain', 'tone', 'colour'];

/** Collapsible camera-match settings control shared by the public page and the extension panel. */
export class CameraMatchPicker {
  readonly #root: HTMLDetailsElement;
  readonly #texts: CameraMatchTexts;
  readonly #current: HTMLSpanElement;
  readonly #slidersBox: HTMLDivElement;
  readonly #radios = new Map<CameraMatchPreset, HTMLInputElement>();
  readonly #sliders = new Map<
    keyof CameraMatchCustom,
    { readonly input: HTMLInputElement; readonly output: HTMLOutputElement }
  >();

  constructor(
    root: HTMLDetailsElement,
    texts: CameraMatchTexts,
    initial: CameraMatchSettings = DEFAULT_CAMERA_MATCH,
  ) {
    this.#root = root;
    this.#texts = texts;

    const summary = document.createElement('summary');
    const title = document.createElement('span');
    title.className = 'camera-match-title';
    title.textContent = texts.title;
    this.#current = document.createElement('span');
    this.#current.className = 'camera-match-current';
    summary.append(title, this.#current);

    const body = document.createElement('div');
    body.className = 'camera-match-body';

    const presets = document.createElement('fieldset');
    presets.className = 'camera-match-presets';
    const legend = document.createElement('legend');
    legend.textContent = texts.presetTitle;
    const choices = CAMERA_MATCH_PRESETS.map((preset) => {
      const input = document.createElement('input');
      Object.assign(input, { type: 'radio', name: 'camera-match', value: preset });
      this.#radios.set(preset, input);
      const label = document.createElement('label');
      label.append(input, texts.presets[preset]);
      return label;
    });
    presets.append(legend, ...choices);

    this.#slidersBox = document.createElement('div');
    this.#slidersBox.className = 'camera-match-sliders';
    for (const key of SLIDERS) {
      const label = document.createElement('label');
      label.className = 'camera-match-slider';
      const head = document.createElement('span');
      head.className = 'camera-match-slider-head';
      const name = document.createElement('span');
      name.textContent = texts.custom[key];
      const output = document.createElement('output');
      head.append(name, output);

      const input = document.createElement('input');
      Object.assign(input, {
        type: 'range',
        name: `camera-match-${key}`,
        min: '0',
        max: '100',
        step: '1',
      });
      this.#sliders.set(key, { input, output });
      label.append(head, input);
      this.#slidersBox.append(label);
    }

    body.append(presets, this.#slidersBox);
    root.replaceChildren(summary, body);
    this.value = initial;

    root.addEventListener('input', () => {
      this.#syncChrome();
    });
    root.addEventListener('change', () => {
      this.#syncChrome();
    });
  }

  get value(): CameraMatchSettings {
    const preset =
      CAMERA_MATCH_PRESETS.find((name) => this.#radios.get(name)?.checked) ??
      DEFAULT_CAMERA_MATCH.preset;
    const read = (key: keyof CameraMatchCustom): number =>
      Number(this.#sliders.get(key)?.input.value);
    return normalizeCameraMatch({
      preset,
      custom: {
        softness: read('softness'),
        grain: read('grain'),
        tone: read('tone'),
        colour: read('colour'),
      },
    });
  }

  set value(settings: CameraMatchSettings) {
    const safe = normalizeCameraMatch(settings);
    const radio = this.#radios.get(safe.preset);
    if (radio) radio.checked = true;
    for (const key of SLIDERS) {
      const control = this.#sliders.get(key);
      if (!control) continue;
      control.input.value = String(safe.custom[key]);
      control.output.textContent = `${String(safe.custom[key])}%`;
    }
    this.#syncChrome();
  }

  set hidden(hidden: boolean) {
    this.#root.hidden = hidden;
  }

  /** Fires whenever a person picks a preset or finishes moving a slider. */
  onChange(listener: () => void, signal?: AbortSignal): void {
    this.#root.addEventListener('change', listener, signal ? { signal } : {});
  }

  #syncChrome(): void {
    const current = this.value;
    this.#current.textContent = this.#texts.presets[current.preset];
    this.#slidersBox.hidden = current.preset !== 'custom';
    for (const key of SLIDERS) {
      const control = this.#sliders.get(key);
      if (control) control.output.textContent = `${String(current.custom[key])}%`;
    }
  }
}
