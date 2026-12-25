import { defineConfig, devices } from "@playwright/test";

/**
 * Tests de integración de punta a punta (ver `e2e/pipeline.spec.ts`): mockean
 * `getUserMedia` (no hay cámara real en CI) y ejercitan el pipeline REAL
 * cámara→worker de inferencia→render contra la app servida por Vite. Cargan de
 * verdad el modelo de MediaPipe (CDN, ver `src/config.ts`) y el worker
 * clásico, así que el timeout es generoso.
 *
 * Corre por separado de `npm test` (vitest, sólo dominio puro): `npm run
 * test:e2e`. In CI it is the `e2e` job of `.github/workflows/ci.yml`, apart from
 * the build because it depends on the MediaPipe CDNs.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5183",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 5183 --strictPort",
    url: "http://localhost:5183",
    reuseExistingServer: !process.env["CI"],
    timeout: 30_000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          // Chromium empaquetado por Playwright no expone GPU real: swiftshader
          // le da un WebGL2 por software suficiente para que la app arranque
          // (mismo criterio que scripts/webgpu-smoke.mjs).
          args: [
            // Not on the CI runner: software WebGPU loses its device there as soon
            // as the scene starts ("Instance dropped in popErrorScope", the limit
            // `scripts/webgpu-smoke.mjs` also tolerates) and the app correctly shows
            // its lost-context screen. Without the flag it takes its WebGL2 path.
            ...(process.env["CI"] ? [] : ["--enable-unsafe-webgpu"]),
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--ignore-gpu-blocklist",
          ],
        },
      },
    },
  ],
});
