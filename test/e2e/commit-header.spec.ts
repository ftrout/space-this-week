import { expect, test } from '@playwright/test';

test('pages, assets and API responses carry X-Commit', async ({ request }) => {
  for (const path of ['/', '/asteroids', '/api/summary']) {
    const response = await request.get(path);
    expect(response.ok(), path).toBeTruthy();
    expect(response.headers()['x-commit'], path).toBe('dev');
  }

  const home = await request.get('/');
  const html = await home.text();
  const asset = html.match(/\/assets\/[^"']+\.js/);
  expect(asset, 'home page names a built script').toBeTruthy();
  const script = await request.get(asset![0]);
  expect(script.ok()).toBeTruthy();
  expect(script.headers()['x-commit']).toBe('dev');
});
