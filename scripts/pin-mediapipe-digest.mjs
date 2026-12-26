/**
 * Regenera el tamaño y el hash de los archivos de MediaPipe que la página está
 * autorizada a ejecutar (`MEDIAPIPE_FILES` en src/config.ts).
 *
 * Se calcula sobre los archivos del paquete npm INSTALADO, no sobre lo que responda
 * el CDN: jsDelivr sirve esos mismos archivos byte a byte, y hashear la copia local
 * hace que lo instalado, lo auditado (`npm audit`) y lo ejecutado sean el mismo
 * artefacto. Hashear la respuesta del CDN pinearía justamente aquello de lo que
 * hay que desconfiar.
 *
 * Uso: node scripts/pin-mediapipe-digest.mjs   (imprime los valores)
 *      node scripts/pin-mediapipe-digest.mjs --write   (los escribe en config.ts)
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const PACKAGE = join(ROOT, "node_modules/@mediapipe/tasks-vision");
const CONFIG = join(ROOT, "src/config.ts");

/** One entry of MEDIAPIPE_FILES: its path inside the package, its size and its hash. */
const ENTRY = /("([^"]+)": \{\s*bytes: )\d+(,\s*sha256:\s*")[^"]*(")/g;

const source = await readFile(CONFIG, "utf8");
let updated = source;
let found = 0;
for (const [entry, head, path, middle, tail] of source.matchAll(ENTRY)) {
  const content = await readFile(join(PACKAGE, path));
  const digest = `sha256-${createHash("sha256").update(content).digest("base64")}`;
  console.log(`${path}: ${content.length} ${digest}`);
  updated = updated.replace(
    entry,
    () => `${head}${content.length}${middle}${digest}${tail}`,
  );
  found++;
}
if (found === 0) {
  console.error("No se encontró MEDIAPIPE_FILES en src/config.ts");
  process.exit(1);
}
if (process.argv.includes("--write")) {
  await writeFile(CONFIG, updated);
  console.log("src/config.ts actualizado");
}
