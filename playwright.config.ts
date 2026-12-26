import { defineConfig, devices } from '@playwright/test';

const page = 'http://localhost:4173/web-ar-hand-tracking/';

// Runs against the build, which is what gets published, never against the development server.
export default defineConfig({
  testDir: 'smoke',
  forbidOnly: !!process.env['CI'],
  use: { baseURL: page },
  projects: [
    { name: 'computer', use: devices['Desktop Chrome'] },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
  webServer: { command: 'npm run preview -- --strictPort', url: page, reuseExistingServer: false },
});
