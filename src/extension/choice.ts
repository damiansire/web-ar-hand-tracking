import { normalizeCameraMatch, type CameraMatchSettings } from '../ways/camera-look';
import { WAYS, type WayName } from '../ways/way';

/** How the person leaves, kept in this computer from one call to the next. */
const KEY = 'way';

/** Camera-match setting, kept in this computer from one call to the next. */
const CAMERA_MATCH_KEY = 'cameraMatch';

export async function keepWay(way: WayName): Promise<void> {
  await chrome.storage.local.set({ [KEY]: way });
}

/** Nothing when they never chose, or when what they chose does not exist anymore. */
export async function savedWay(): Promise<WayName | undefined> {
  const { [KEY]: saved } = await chrome.storage.local.get(KEY);
  return WAYS.find((name) => name === saved);
}

export async function keepCameraMatch(settings: CameraMatchSettings): Promise<void> {
  await chrome.storage.local.set({ [CAMERA_MATCH_KEY]: normalizeCameraMatch(settings) });
}

/** Nothing when they never chose, or normalized when kept. */
export async function savedCameraMatch(): Promise<CameraMatchSettings | undefined> {
  const { [CAMERA_MATCH_KEY]: saved } = await chrome.storage.local.get(CAMERA_MATCH_KEY);
  if (saved === undefined) return undefined;
  return normalizeCameraMatch(saved);
}
