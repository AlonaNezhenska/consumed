import { expect, test } from '@playwright/test';

/** Gemma suggests what the databases didn't know; only what you approve is saved. Every outside service is faked. */
test('Gemma suggests missing details and only approved ones are saved', async ({ page }) => {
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
    await r.fulfill(json({ candidates: [{ content: { parts: [{ text: '{"1": {"genre": "Comedy", "episodes": 11, "minutes": 22}}' }] } }] }));
  });

  // A backup with one finished series nobody knows anything about.
  const backup = {
    app: 'consumed', schemaVersion: 4, exportedAt: '2026-12-10T00:00:00.000Z',
    items: [{ id: '7d0b5d3e-1111-4222-8333-944455556666', type: 'series', title: 'Obscure Cartoon Thing', status: 'finished', dateFinished: '2026-01-01', createdAt: 1, updatedAt: 1 }],
  };
  await page.goto('/#/settings');
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('button', { name: 'Import 1 item' }).click();
  await expect(page.locator('.toast')).toContainText('Imported 1 item');
  await page.getByRole('link', { name: /Missing details \(1\)/ }).click();

  // Nothing is saved by asking.
  await page.getByRole('button', { name: 'Ask Gemma' }).click();
  const review = page.getByRole('list', { name: 'Suggestions to approve' });
  await expect(review).toContainText('Obscure Cartoon Thing');
  expect(asked).toContain('models/gemma-4-31b-it:generateContent');
  expect(asked).toContain('needs: genre, episodes, minutes');

  // Untick the episode count, correct the length; keep the rest.
  await review.getByRole('checkbox', { name: /Episodes/ }).uncheck();
  await review.getByRole('textbox', { name: /^Minutes for/ }).fill('0');
  await page.getByRole('button', { name: 'Save 2 of 3' }).click();
  await expect(page.getByText(/doesn’t look right/)).toBeVisible();
  await review.getByRole('textbox', { name: /^Minutes for/ }).fill('22');
  await page.getByRole('button', { name: 'Save 2 of 3' }).click();
  await expect(page.getByText('Saved 2 details.')).toBeVisible();

  await page.goto('/#/shelf');
  await expect(page.getByRole('heading', { name: /^Comedy/ })).toBeVisible();
  await page.getByRole('link', { name: /Obscure Cartoon Thing/ }).first().click();
  await expect(page.getByText(/22 min/).first()).toBeVisible();
  await expect(page.getByText(/11 episodes/)).toHaveCount(0);
});
