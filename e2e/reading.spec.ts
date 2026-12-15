import { openShelfView, pickGenre } from './helpers';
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
      .filter((e) => e.getBoundingClientRect().right > vw + 1 && !e.closest('.cards, .chips, [aria-hidden="true"], .visually-hidden'))
      .map((e) => `${e.tagName}.${(e as HTMLElement).className}`)
      .slice(0, 5);
  });
  expect(wide, label).toEqual([]);
}

test('reading now: notes and quotes, audiobooks, words read', async ({ page }) => {
  // One long story from start to finish: about 25 seconds on a quiet machine.
  test.setTimeout(90_000);
  await page.goto('/#/library');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill('Dune');
  await sheet.getByText('More details').click();
  await sheet.locator('label.switch').click();
  await expect(sheet.getByRole('switch', { name: /Audiobook/ })).toBeChecked();
  await sheet.getByRole('radio', { name: 'In progress' }).dispatchEvent('click');
  await sheet.getByLabel('Pages').fill('412');
  await expect(sheet.getByText('About 103,000 words')).toBeVisible();
  await pickGenre(sheet, 'Science fiction');
  await noSideScroll(page, 'add sheet');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();

  // "On the go" card → this book's notebook, which opens like a real one.
  const now = page.getByRole('region', { name: /On the go/ });
  await expect(now.getByRole('link', { name: 'Dune', exact: true })).toBeVisible();
  await now.getByRole('link', { name: /Notebook/ }).click();
  const book = page.getByRole('region', { name: 'Dune' });
  await expect(book.getByRole('group', { name: 'Dune, page 1' })).toBeVisible();

  // Write in the empty box: tap it twice, type, select a word, highlight, then quote.
  const box = book.getByRole('textbox', { name: 'Text on Dune, page 1' }).last();
  await box.click();
  await box.click();
  await expect(box).toBeFocused();
  await page.keyboard.type('Slow start. Fear is the mind-killer. Great world.');
  await box.evaluate((el) => {
    const t = el.firstChild!;
    const r = document.createRange();
    r.setStart(t, 0);
    r.setEnd(t, 10);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  });
  await page.getByRole('button', { name: 'Mint highlight' }).click();
  await expect(box.locator('mark.hl-mint')).toHaveText('Slow start');
  await box.evaluate((el) => {
    const t = [...el.childNodes].find((n) => n.nodeType === 3 && n.nodeValue!.includes('Fear'))!;
    const i = t.nodeValue!.indexOf('Fear');
    const r = document.createRange();
    r.setStart(t, i);
    r.setEnd(t, i + 'Fear is the mind-killer.'.length);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  });
  await page.getByRole('button', { name: '“ Quote' }).click();
  await expect(box.locator('mark.quote')).toHaveText('Fear is the mind-killer.');

  // A sticker and a photo, overlapping the text.
  await page.getByRole('button', { name: /Sticker/ }).click();
  await page.getByRole('button', { name: 'Add sticker ★' }).click();
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 800; c.height = 600;
    const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 800, 600);
    g.addColorStop(0, '#d9a5b3'); g.addColorStop(1, '#6b8f71');
    x.fillStyle = g; x.fillRect(0, 0, 800, 600);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await page.locator('input[type=file][multiple]').setInputFiles({ name: 'trip.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(book.locator('.block.image img')).toBeVisible();

  // Draw a line with the pen.
  // Pick Draw for real (a forced click can miss when the toolbar wraps on a narrow phone).
  await page.locator('label.tool', { hasText: 'Draw' }).click();
  await expect(page.getByRole('radio', { name: /Draw/ })).toBeChecked();
  await expect(book.locator('.drawing')).toHaveCount(1);
  const pageArea = book.getByRole('group', { name: 'Dune, page 1' });
  // Mid-page, clear of anything pinned to the bottom of the screen.
  await pageArea.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(async () => {
    const area = (await pageArea.boundingBox())!;
    const y = Math.min(area.y + area.height * 0.5, page.viewportSize()!.height * 0.5);
    await page.mouse.move(area.x + area.width * 0.15, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(area.x + area.width * (0.15 + i * 0.05), y - (i % 2) * 12);
    await page.mouse.up();
    expect(await book.locator('svg.ink path').count()).toBeGreaterThan(0);
  }).toPass({ timeout: 10_000 });
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
  await noSideScroll(page, 'notebook');
  await page.screenshot({ path: `test-results/notebook-${test.info().project.name}.png`, fullPage: true });

  // A second page, then turn back to the first.
  await page.getByRole('button', { name: /New page/ }).click();
  await expect(page.locator('.where')).toHaveText('2 of 2');
  await page.getByRole('button', { name: /Previous/ }).click();
  await expect(page.locator('.where')).toHaveText('1 of 2');
  await noViolations(page, 'notebook editor');

  // The quote shows on the details page.
  await page.goto('/#/library');
  await page.getByRole('link', { name: 'Dune', exact: true }).last().click();
  await expect(page.locator('.quotes blockquote')).toHaveText('Fear is the mind-killer.');
  await expect(page.getByText('Audiobook', { exact: true })).toBeVisible();
  await noSideScroll(page, 'detail');
  await noViolations(page, 'detail');

  // Finish it; notes survive editing.
  await page.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('form', { name: 'Edit' });
  await edit.getByRole('radio', { name: 'Finished' }).dispatchEvent('click');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.quotes blockquote')).toHaveText('Fear is the mind-killer.');

  // Leaf through every notebook page.
  await page.goto('/#/notebook');
  await expect(page.getByRole('group', { name: 'Dune, page 1' }).first()).toBeVisible();
  await page.screenshot({ path: `test-results/all-notebook-${test.info().project.name}.png` });
  await noViolations(page, 'all notebooks');

  // Shelf: counted as read, unless audiobooks are left out.
  await page.goto('/#/shelf');
  const totals = page.getByRole('region', { name: 'Totals' });
  await expect(totals).toContainText('103,000 words read');
  await expect(page.getByRole('heading', { name: /Science fiction/ })).toBeVisible();
  await totals.getByText('About these numbers').click();
  await page.getByRole('switch', { name: /Count audiobooks/ }).uncheck();
  await expect(totals).not.toContainText('words read');
  await noSideScroll(page, 'shelf');
  await noViolations(page, 'shelf');
});

test('shelf filters by type and AI setup is explained', async ({ page }) => {
  await page.goto('/#/library');
  for (const [title, type] of [['Arrival', 'Movie'], ['Ao3 fic', 'Fan fiction'], ['Piranesi', 'Book']] as const) {
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Add' });
    await sheet.getByLabel('Title').fill(title);
    await sheet.getByRole('radio', { name: type, exact: true }).dispatchEvent('click');
    await pickGenre(sheet);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
  }
  await page.goto('/#/shelf');
  const shelf = page.locator('.shelf');
  await expect(shelf.getByRole('link')).toHaveCount(3);
  await openShelfView(page);
  const view = page.getByRole('region', { name: 'View and filter' });
  await view.getByRole('button', { name: /Book/ }).click();
  await view.getByRole('button', { name: /Fan fiction/ }).click();
  await expect(shelf.getByRole('link')).toHaveCount(2);
  await view.getByRole('button', { name: 'All' }).click();
  await expect(shelf.getByRole('link')).toHaveCount(3);

  // Gemma lives on the Missing details page, not on the shelf.
  await expect(page.getByRole('button', { name: /Sort into categories/ })).toHaveCount(0);

  await page.goto('/#/settings');
  await page.getByText('Gemma with your own key').click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/doesn’t look like an API key/)).toBeVisible();
  await noViolations(page, 'AI settings');
});
