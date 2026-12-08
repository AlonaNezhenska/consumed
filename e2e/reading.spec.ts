import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function noViolations(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.help}`)).toEqual([]);
}

/** Nothing should make the page scroll sideways on a phone. */
async function noSideScroll(page: Page, label: string) {
  const wide = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    return [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > vw + 1 && !e.closest('.cards, [aria-hidden="true"], .visually-hidden'))
      .map((e) => `${e.tagName}.${(e as HTMLElement).className}`)
      .slice(0, 5);
  });
  expect(wide, label).toEqual([]);
}

test('reading now: notes and quotes, audiobooks, words read', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill('Dune');
  await sheet.getByRole('switch', { name: /Audiobook/ }).check();
  await sheet.getByText('More details').click();
  await sheet.getByLabel('Status').selectOption('in_progress');
  await sheet.getByLabel('Pages').fill('412');
  await expect(sheet.getByText('About 103,000 words')).toBeVisible();
  await sheet.getByLabel('Category').fill('Science fiction');
  await noSideScroll(page, 'add sheet');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();

  // "On the go" card → straight to the note box.
  const now = page.getByRole('region', { name: /On the go/ });
  await expect(now.getByRole('link', { name: 'Dune' })).toBeVisible();
  await now.getByRole('button', { name: /Add note/ }).click();
  await expect(page.locator('#j-text')).toBeFocused();
  await page.locator('#j-text').fill('Slow start, great world.');
  await page.getByRole('button', { name: 'Add note' }).click();
  await page.getByRole('radio', { name: 'Quote' }).check();
  await page.locator('#j-text').fill('Fear is the mind-killer.');
  await page.getByLabel(/Page or chapter/).fill('p. 8');
  await page.getByRole('button', { name: 'Add quote' }).click();
  await expect(page.locator('blockquote')).toHaveText('Fear is the mind-killer.');
  await expect(page.getByText('Quote · ').first()).toContainText('p. 8');
  await expect(page.getByText('Audiobook', { exact: true })).toBeVisible();
  await noSideScroll(page, 'detail');
  await noViolations(page, 'detail with journal');

  // Delete a note, then undo.
  await page.getByRole('button', { name: 'Delete this note' }).click();
  await expect(page.getByText('Slow start, great world.')).toBeHidden();
  await page.getByRole('button', { name: 'Undo delete' }).click();
  await expect(page.getByText('Slow start, great world.')).toBeVisible();

  // Finish it; notes survive editing.
  await page.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('form', { name: 'Edit' });
  await edit.getByLabel('Status').selectOption('finished');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('blockquote')).toHaveText('Fear is the mind-killer.');

  // Shelf: counted as read, unless audiobooks are left out.
  await page.goto('/#/shelf');
  await expect(page.locator('.big').first()).toHaveText('103,000');
  await expect(page.getByRole('heading', { name: /Science fiction/ })).toBeVisible();
  await page.getByRole('switch', { name: /Count audiobooks/ }).uncheck();
  await expect(page.getByText('words read')).toBeVisible();
  await expect(page.locator('.big').first()).toHaveText('0');
  await noSideScroll(page, 'shelf');
  await noViolations(page, 'shelf');
});

test('shelf filters by type and AI setup is explained', async ({ page }) => {
  await page.goto('/');
  for (const [title, type] of [['Arrival', 'Movie'], ['Ao3 fic', 'Fan fiction'], ['Piranesi', 'Book']] as const) {
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Add' });
    await sheet.getByLabel('Title').fill(title);
    await sheet.getByRole('radio', { name: type, exact: true }).check({ force: true });
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
  }
  await page.goto('/#/shelf');
  const shelf = page.locator('.shelf');
  await expect(shelf.getByRole('link')).toHaveCount(3);
  await page.getByRole('button', { name: /Book/ }).click();
  await page.getByRole('button', { name: /Fan fiction/ }).click();
  await expect(shelf.getByRole('link')).toHaveCount(2);
  await page.getByRole('button', { name: 'All' }).click();
  await expect(shelf.getByRole('link')).toHaveCount(3);

  await page.getByRole('button', { name: 'Sort into categories with AI' }).click();
  await expect(page.getByText(/Set up Gemma in/)).toBeVisible();

  await page.goto('/#/settings');
  await page.getByText('Gemma on Google AI Studio').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/doesn’t look like an API key/)).toBeVisible();
  await noViolations(page, 'AI settings');
});
