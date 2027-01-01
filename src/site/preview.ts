import { Vanish } from '../room/vanish';
import type { CameraMatchPicker } from '../ways/camera-match-picker';
import type { LoudWay, WayName } from '../ways/way';
import { Ways } from '../ways/ways';
import { createDemoScene, type DemoScene } from './scene';
import type { Stage } from './stage';

const HOLD_MS = 1_000;
const QUICK_TAP_MS = 300;
const QUICK_FILL_MS = 420;
const AUTO_RETURN_PAUSE_MS = 1_800;

/**
 * Interactive preview running the real Ways + Vanish engine over the illustrated studio scene
 * before the user opens their camera. Keeps zero WebGL2 contexts alive on initial load and
 * plays silently so browsing effects never triggers audio.
 */
export class DemoPreview {
  readonly #stage: Stage;
  readonly #cameraMatch: CameraMatchPicker;
  readonly #onGone: (gone: boolean) => void;
  #scene: DemoScene | undefined;
  #ways: Ways | undefined;
  #vanish: Vanish<LoudWay> | undefined;
  #active = true;
  #token = 0;
  #frame = 0;
  #holdFrame = 0;
  #returnTimer = 0;
  #holdStartedAt = 0;
  #holding = false;

  constructor(stage: Stage, cameraMatch: CameraMatchPicker, onGone: (gone: boolean) => void) {
    this.#stage = stage;
    this.#cameraMatch = cameraMatch;
    this.#onGone = onGone;
  }

  async mount(): Promise<void> {
    const scene = await createDemoScene();
    if (!this.#active) return;
    this.#scene = scene;
    this.#paintStill();
  }

  /** Plays a full vanish -> hold -> return cycle when a user picks an effect card. */
  playWay(way: WayName): void {
    if (!this.#active) return;
    this.#cancelTimers();
    this.#cancelHold();
    const mine = ++this.#token;
    void this.#runWay(way, mine, true);
  }

  /** Starts the 1-second closing ring around the illustrated hands. */
  startHold(way: WayName): void {
    if (!this.#active || !this.#scene || this.#holding) return;
    this.#cancelTimers();
    this.#holding = true;
    this.#holdStartedAt = performance.now();
    const scene = this.#scene;
    const tick = () => {
      if (!this.#active || !this.#holding) return;
      const held = Math.min(1, (performance.now() - this.#holdStartedAt) / HOLD_MS);
      if (held >= 1) {
        this.#holding = false;
        this.#holdFrame = 0;
        this.#stage.demoRing(scene.hands, 1, true);
        this.#triggerToggle(way);
        return;
      }
      this.#stage.demoRing(scene.hands, held, false);
      this.#holdFrame = requestAnimationFrame(tick);
    };
    tick();
  }

  /** Completes a quick tap with a fast ring fill, or cancels an incomplete hold. */
  releaseHold(way: WayName): void {
    if (!this.#active || !this.#scene || !this.#holding) return;
    const elapsed = performance.now() - this.#holdStartedAt;
    this.#holding = false;
    cancelAnimationFrame(this.#holdFrame);
    this.#holdFrame = 0;
    if (elapsed >= QUICK_TAP_MS) {
      this.#stage.demoRing(this.#scene.hands, 0, false);
      return;
    }
    const scene = this.#scene;
    const startHeld = elapsed / HOLD_MS;
    const started = performance.now();
    const fill = () => {
      if (!this.#active) return;
      const progress = Math.min(1, (performance.now() - started) / QUICK_FILL_MS);
      const held = startHeld + (1 - startHeld) * progress;
      if (progress >= 1) {
        this.#holdFrame = 0;
        this.#stage.demoRing(scene.hands, 1, true);
        this.#triggerToggle(way);
        return;
      }
      this.#stage.demoRing(scene.hands, held, false);
      this.#holdFrame = requestAnimationFrame(fill);
    };
    fill();
  }

  cancelHold(): void {
    this.#cancelHold();
  }

  /** Synchronously tears down every WebGL context, animation frame, and timer before the camera starts. */
  stop(): void {
    this.#active = false;
    this.#token++;
    this.#cancelTimers();
    this.#cancelHold();
    this.#vanish?.close();
    this.#vanish = undefined;
    this.#ways?.close();
    this.#ways = undefined;
    this.#stage.show();
  }

  #triggerToggle(way: WayName): void {
    const mine = ++this.#token;
    void this.#runWay(way, mine, false);
  }

  async #runWay(way: WayName, mine: number, autoReturn: boolean): Promise<void> {
    const scene = (this.#scene ??= await createDemoScene());
    if (!this.#active || mine !== this.#token) return;

    this.#ways ??= new Ways({
      calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
      cameraMatch: () => this.#cameraMatch.value,
    });

    // Card clicks always showcase the dramatic vanish from the start, even if already gone.
    if (autoReturn && this.#vanish?.gone) {
      this.#vanish.close();
      this.#vanish = undefined;
      this.#onGone(false);
    }

    if (!this.#vanish) {
      const room = await scene.makeRoom();
      if (this.#isStale(mine)) {
        room.close();
        return;
      }
      this.#vanish = new Vanish<LoudWay>(room);
    }

    const vanish = this.#vanish;
    const isLeaving = !vanish.gone;
    const opened = isLeaving ? await this.#ways.open(way, vanish.used) : vanish.way;
    if (this.#isStale(mine)) return;

    const cut = await scene.makeCut();
    if (this.#isStale(mine)) {
      cut.room.close();
      cut.person.close();
      return;
    }

    if (isLeaving) vanish.use(opened);
    const now = performance.now();
    vanish.turn(cut, now);
    this.#stage.flashBurst();
    this.#onGone(vanish.gone);
    this.#startPaintLoop(scene, vanish, mine);

    if (autoReturn && vanish.gone) {
      const wait = vanish.busyFor(now) + AUTO_RETURN_PAUSE_MS;
      this.#returnTimer = window.setTimeout(() => {
        if (this.#isStale(mine) || !vanish.gone) return;
        void this.#returnNow(scene, vanish, mine);
      }, wait);
    }
  }

  #isStale(mine: number): boolean {
    return !this.#active || mine !== this.#token;
  }

  async #returnNow(scene: DemoScene, vanish: Vanish<LoudWay>, mine: number): Promise<void> {
    const cut = await scene.makeCut();
    if (!this.#active || mine !== this.#token) {
      cut.room.close();
      cut.person.close();
      return;
    }
    vanish.turn(cut, performance.now());
    this.#onGone(vanish.gone);
    this.#startPaintLoop(scene, vanish, mine);
  }

  #startPaintLoop(scene: DemoScene, vanish: Vanish<LoudWay>, mine: number): void {
    cancelAnimationFrame(this.#frame);
    const paint = () => {
      if (!this.#active || mine !== this.#token) return;
      const now = performance.now();
      if (vanish.here(now)) {
        this.#paintStill();
        this.#frame = 0;
        return;
      }
      this.#stage.paint(scene.size, (pencil) => {
        vanish.paint(pencil, scene.composite, scene.size, now);
      });
      if (vanish.moving(now)) {
        this.#frame = requestAnimationFrame(paint);
      } else {
        this.#frame = 0;
      }
    };
    paint();
  }

  #paintStill(): void {
    const scene = this.#scene;
    if (!scene) return;
    this.#stage.paint(scene.size, (pencil) => {
      scene.paintStill(pencil);
    });
  }

  #cancelTimers(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    clearTimeout(this.#returnTimer);
    this.#returnTimer = 0;
  }

  #cancelHold(): void {
    this.#holding = false;
    cancelAnimationFrame(this.#holdFrame);
    this.#holdFrame = 0;
    if (this.#scene) this.#stage.demoRing(this.#scene.hands, 0, false);
  }
}
