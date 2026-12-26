/**
 * Configuración centralizada de los assets de MediaPipe.
 *
 * Se cargan desde el CDN oficial de jsDelivr, fijados a la versión exacta del
 * paquete `@mediapipe/tasks-vision` instalado. Si en el futuro se quieren
 * self-hostear, basta con copiar el directorio `wasm` y el `.task` a `public/`
 * y cambiar estas dos URLs por rutas locales.
 *
 * El paquete npm NO se importa desde ningún módulo: existe sólo para fijar y
 * auditar (`npm audit`) la versión que el worker baja del CDN en runtime. Por eso
 * `package.json` lo declara con versión EXACTA (sin caret) y `config.test.ts`
 * asserta que esta constante y la del manifest coincidan: con caret, un bump de
 * Dependabot movía lo auditado y dejaba intacto lo ejecutado, en silencio.
 */
export const TASKS_VISION_VERSION = "0.10.35";

/**
 * Lo que la página está autorizada a ejecutar: tamaño (ya descomprimido) y hash SRI de
 * cada archivo del paquete que se baja del CDN.
 *
 * Los archivos se bajan con `fetch` y se ejecutan desde un Blob URL, camino en el que
 * el atributo `integrity` de `<script>` no aplica: el pin de versión fija QUÉ se
 * pide, no QUÉ llega. Sin esta comprobación, cualquier respuesta 200 del CDN se
 * ejecutaba en el mismo contexto que los cuadros de la cámara (fail-open), lo que
 * choca de frente con la promesa de privacidad del README. `inference/model-files.ts`
 * los comprueba a todos antes de crear el worker.
 *
 * The size is for the loading percentage: jsDelivr sends the files compressed, so the
 * response cannot say how much is left.
 *
 * Los valores salen del paquete npm instalado (jsDelivr sirve esos archivos tal cual,
 * byte a byte); `config.test.ts` los recalcula desde `node_modules` y falla si
 * difieren, así que no pueden quedar viejos en silencio. Para regenerarlos tras un
 * bump: `node scripts/pin-mediapipe-digest.mjs --write`.
 */
export const MEDIAPIPE_FILES = {
  "vision_bundle.cjs": {
    bytes: 137566,
    sha256: "sha256-f7pPmAcpfiKTcTGN9Xfpb8nxs9k+eQdeN5it4vx5DJ4=",
  },
  "wasm/vision_wasm_internal.js": {
    bytes: 322044,
    sha256: "sha256-5/2YWOjo8iHZuW7dwR+OB38mPgt7vXnTy+iCsTQnT4w=",
  },
  "wasm/vision_wasm_internal.wasm": {
    bytes: 11153617,
    sha256: "sha256-alxkWEwqthx2O24gSvvbx84cr39SFhhzIryo35T2Rrw=",
  },
  "wasm/vision_wasm_nosimd_internal.js": {
    bytes: 321847,
    sha256: "sha256-Q40f6P9/TZRgJbwhHCkVQ8A32KN4XtTu5g8fUhsjYpY=",
  },
  "wasm/vision_wasm_nosimd_internal.wasm": {
    bytes: 10481398,
    sha256: "sha256-ijCS00x50/V+a6hZIQXoqQ9rB8J4kf/s0UzKQov9PjE=",
  },
} as const;

/** De dónde se bajan los archivos de `MEDIAPIPE_FILES`. */
export const MEDIAPIPE_PACKAGE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}`;

/**
 * Modelo de detección de manos (float16, versión 1).
 *
 * It is not in the npm package, so there is no second copy to compare it with: the size
 * and the hash are those of the published file, whose URL carries its version and has
 * not changed since 2023. If the URL changes, the page refuses the new file (and the
 * `e2e` job fails) until both are updated:
 * `curl -s <url> | openssl dgst -sha256 -binary | base64`.
 */
export const HAND_LANDMARKER_MODEL = {
  url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  bytes: 7819105,
  sha256: "sha256-+8KjAIDDxVcJO13fwzRpgTLrNBBEzO4yLM+LzzYHzeE=",
} as const;
