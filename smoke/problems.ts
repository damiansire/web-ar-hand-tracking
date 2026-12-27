import type { Page } from '@playwright/test';

/** What goes wrong in the page from here on. Call it before opening it, so that nothing is missed. */
export function watchProblems(page: Page, home = ''): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    // Without a graphics card, the browser complains of being slow. That is not a problem of the page.
    if (message.text().includes('GL Driver Message (OpenGL, Performance')) return;
    if (['error', 'warning'].includes(message.type())) problems.push(message.text());
  });
  // The page promises that nothing leaves the device.
  page.on('request', (request) => {
    const { protocol, origin } = new URL(request.url());
    if (protocol !== 'data:' && protocol !== 'blob:' && origin !== new URL(home).origin) {
      problems.push(`asked ${request.url()}`);
    }
  });
  page.on('websocket', (socket) => problems.push(`opened ${socket.url()}`));
  return problems;
}
