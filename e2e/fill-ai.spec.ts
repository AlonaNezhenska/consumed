import { expect, test } from '@playwright/test';

/** Fill them in asks Gemma for what the databases don't know. Every outside service is faked. */
test('Fill them in asks Gemma for categories the databases didn’t find', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('consumed:lookup', 'on');
    localStorage.setItem('consumed:ai', JSON.stringify({ provider: 'google', key: 'test_key_abcdefghijklmnopqrstuv', model: '' }));
  });
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/search?**', (r) => r.fulfill(json({ results: [], failed: [] })));
  await page.route('**/api/details?**', (r) => r.fulfill(json({ result: null })));
  await page.route('**/api/image?**', (r) => r.fulfill({ status: 404, body: '' }));
  let asked = '';
  await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
    asked = r.request().url() + '\n' + (r.request().postData() ?? '');
    await r.fulfill(json({ candidates: [{ content: { parts: [{ text: '{"1": "Comedy"}' }] } }] }));
  });

  // A backup with one series nobody has a category for.
  const backup = {
    app: 'consumed', schemaVersion: 4, exportedAt: '2026-12-10T00:00:00.000Z',
    items: [{ id: '7d0b5d3e-1111-4222-8333-944455556666', type: 'series', title: 'Obscure Cartoon Thing', status: 'finished', dateFinished: '2026-01-01', minutes: 11, createdAt: 1, updatedAt: 1 }],
  };
  await page.goto('/#/settings');
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('button', { name: 'Import 1 item' }).click();
  await page.reload();
  await expect(page.getByText(/asked of gemma-3-27b-it/)).toBeVisible();
  await page.getByRole('button', { name: 'Fill them in' }).click();
  await expect(page.getByText(/gemma-3-27b-it suggested 1 more category/)).toBeVisible({ timeout: 20_000 });

  expect(asked).toContain('models/gemma-3-27b-it:generateContent');
  expect(asked).toContain('Obscure Cartoon Thing');
  await page.goto('/#/shelf');
  await expect(page.getByRole('heading', { name: /^Comedy/ })).toBeVisible();
});
