import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  HAND_LANDMARKER_MODEL,
  MEDIAPIPE_FILES,
  MEDIAPIPE_PACKAGE_URL,
  TASKS_VISION_VERSION,
} from "./config";

/**
 * `@mediapipe/tasks-vision` está en `dependencies` pero ningún módulo lo importa:
 * el código que corre en el navegador se baja del CDN con la versión de
 * `TASKS_VISION_VERSION`. Es decir que `npm audit` audita el paquete instalado y
 * el usuario ejecuta el del CDN. Mientras las dos versiones sean la MISMA eso
 * sigue teniendo sentido; si driftean, el gate de supply-chain pasa a mirar un
 * artefacto que nadie ejecuta, sin que nada falle.
 *
 * Antes el drift era el caso esperado: `package.json` declaraba `^0.10.35`, así
 * que el primer bump de Dependabot movía lo auditado y dejaba clavado lo
 * ejecutado. Este test lo convierte en un fallo de CI.
 */
const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { dependencies: Record<string, string> };

describe("versión de MediaPipe", () => {
  it("la versión que se baja del CDN es la misma que se instala y se audita", () => {
    expect(pkg.dependencies["@mediapipe/tasks-vision"]).toBe(TASKS_VISION_VERSION);
  });

  it("el rango del manifest es exacto (sin ^ ni ~): auditar otra versión no serviría", () => {
    expect(pkg.dependencies["@mediapipe/tasks-vision"]).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("las URLs del CDN llevan esa versión, no una hardcodeada aparte", () => {
    expect(MEDIAPIPE_PACKAGE_URL.endsWith(`@${TASKS_VISION_VERSION}`)).toBe(true);
  });
});

/**
 * La página sólo ejecuta estos archivos si su SHA-256 coincide con el pineado. Si un
 * pin queda viejo (bump de versión sin regenerarlo) la app deja de arrancar, que
 * es el fallo correcto pero sólo si se descubre en CI y no en producción. Este
 * test los recalcula desde el paquete instalado, que son exactamente los archivos que
 * jsDelivr sirve. El tamaño, además, es el del porcentaje de carga.
 */
describe("integridad de los archivos de MediaPipe", () => {
  it.each(Object.entries(MEDIAPIPE_FILES))(
    "%s: lo instalado = lo ejecutado",
    (path, pinned) => {
      const installed = readFileSync(
        new URL(`../node_modules/@mediapipe/tasks-vision/${path}`, import.meta.url),
      );
      const digest = createHash("sha256").update(installed).digest("base64");
      expect(pinned).toEqual({ bytes: installed.length, sha256: `sha256-${digest}` });
    },
  );

  it('the URL of the model carries its version: its pin would not hold for "latest"', () => {
    expect(HAND_LANDMARKER_MODEL.url).toMatch(/\/float16\/\d+\/hand_landmarker\.task$/);
  });
});
