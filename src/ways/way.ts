import type { Way } from '../room/vanish';
import type { CameraMatchSettings } from './camera-look';

/** The ways of leaving, as they are offered. */
export const WAYS = ['smoke', 'crows', 'spiral', 'fire', 'sand', 'lightning', 'water'] as const;
export type WayName = (typeof WAYS)[number];

export interface LoudWay extends Way {
  readonly name: WayName;
  /** Whether the last one who turned did it with all that it has, also its sound. If not, they fade. */
  readonly isLoud: boolean;
  /** Waits until all can be painted, without stopping the page. Fails when `signal` says that it is enough. */
  open(signal: AbortSignal): Promise<void>;
  close(): void;
}

export interface WayOptions {
  /** For who asks their system for less motion. */
  readonly calm?: boolean;
  readonly random?: () => number;
  /** Active camera-matching settings, read whenever a turn starts so changes apply without reopening graphics. */
  readonly cameraMatch?: () => CameraMatchSettings;
}
