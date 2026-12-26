import { test, expect, type Page } from "@playwright/test";

/**
 * On a phone the sliders covered the bar of options and the camera button covered the
 * last experience. This mounts the real view, without camera nor detector, and checks
 * that every control can be touched: big enough, inside the window and with nothing
 * on top.
 */
interface Control {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly reachable: boolean;
}

async function mountView(page: Page): Promise<void> {
  await page.goto("/");
  await page.evaluate(async () => {
    const path = "/src/ui/ar-view.ts";
    const { arView } = (await import(path)) as typeof import("../src/ui/ar-view");
    document.body.append(arView().root);
  });
}

/** Every visible control, going into the Shadow DOM of the components. */
function visibleControls(page: Page): Promise<Control[]> {
  return page.evaluate(() => {
    const roots: (Document | ShadowRoot)[] = [document];
    const controls: Control[] = [];
    for (const root of roots) {
      for (const el of root.querySelectorAll<HTMLElement>("*")) {
        if (el.shadowRoot) roots.push(el.shadowRoot);
        const inView = el.closest(".ar-view") ?? root instanceof ShadowRoot;
        if (!inView || !el.matches("button, input:not(.hidden-color)")) continue;
        const box = el.getBoundingClientRect();
        if (box.width === 0) continue;
        // The centre and near the middle of each side (the camera button has no corners).
        const points = [
          [0.5, 0.5],
          [0.5, 0.1],
          [0.5, 0.9],
          [0.1, 0.5],
          [0.9, 0.5],
        ] as const;
        const reachable = points.every(([across, down]) => {
          const x = box.left + box.width * across;
          const y = box.top + box.height * down;
          let top = document.elementFromPoint(x, y);
          while (top?.shadowRoot) {
            const inner: Element | null = top.shadowRoot.elementFromPoint(x, y);
            if (!inner || inner === top) break;
            top = inner;
          }
          return top !== null && el.contains(top);
        });
        controls.push({
          name: el.getAttribute("aria-label") ?? el.tagName,
          // Not from the box: a button shrinks for a moment when it is pressed.
          width: el.offsetWidth,
          height: el.offsetHeight,
          reachable,
        });
      }
    }
    return controls;
  });
}

function problems(controls: readonly Control[]): Control[] {
  return controls.filter((c) => !c.reachable || c.width < 44 || c.height < 44);
}

for (const [width, height] of [
  [360, 740],
  [412, 839],
  [839, 412],
] as const) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test("every control can be touched, with the panel closed and open", async ({
      page,
    }) => {
      await mountView(page);
      const closed = await visibleControls(page);
      expect(closed).toHaveLength(23);
      expect(problems(closed)).toEqual([]);

      // The most crowded state: the two options with a color, and the panel.
      await page.getByRole("button", { name: /^Aristas/ }).tap();
      await page.getByRole("button", { name: /^Fondo/ }).tap();
      const settings = page.getByRole("button", { name: /^Ajustes/ });
      await settings.tap();
      await expect(settings).toHaveAttribute("aria-expanded", "true");
      const open = await visibleControls(page);
      expect(open).toHaveLength(30);
      expect(problems(open)).toEqual([]);

      await settings.tap();
      expect(await visibleControls(page)).toHaveLength(23);
    });
  });
}

test("a desktop window keeps the sliders in sight and has no panel button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1663, height: 875 });
  await mountView(page);
  await expect(page.getByRole("slider", { name: /^Tamaño/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Ajustes/ })).toBeHidden();
});
