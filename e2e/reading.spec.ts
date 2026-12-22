import { addItem, openShelfView, pickGenre } from './helpers';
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

  // Tap an empty spot and type; select a word, highlight, then quote.
  await book.getByRole('group', { name: 'Dune, page 1' }).click({ position: { x: 40, y: 250 } });
  const box = book.getByRole('textbox', { name: 'Text on Dune, page 1' }).last();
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
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Sticker', exact: true }).click();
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
  await page.locator('[data-pick=here]').setInputFiles({ name: 'trip.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(book.locator('.block.image img')).toBeVisible();

  // Draw a line with the pen.
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Draw', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pen', exact: true })).toHaveAttribute('aria-pressed', 'true');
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
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Add page', exact: true }).click();
  await page.getByRole('button', { name: /^Blank page/ }).click();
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

test('a photo of a paper page becomes a page, and its writing can be read into text to check first', async ({ page }) => {
  let sent = '';
  await page.route('**/api/ai', async (r) => {
    sent = r.request().postData() ?? '';
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ text: '{"pieces": [{"kind": "heading", "text": "Chapter one"}, {"kind": "text", "text": "Liked the [?] start"}, {"kind": "quote", "text": "All we have to decide"}]}' }) });
  });
  await page.goto('/#/library');
  await addItem(page, 'Paper Pages', 'Book');
  await page.getByRole('link', { name: /Paper Pages/ }).first().click();
  await page.getByRole('main').getByRole('link', { name: /Open notebook/ }).or(page.getByRole('main').getByRole('button', { name: /Open notebook/ })).first().click();
  const book = page.getByRole('region', { name: 'Paper Pages' });
  await expect(book.getByRole('group', { name: 'Paper Pages, page 1' })).toBeVisible();

  const jpg = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 900; c.height = 1200;
    const x = c.getContext('2d')!;
    x.fillStyle = '#f4efe2'; x.fillRect(0, 0, 900, 1200);
    x.fillStyle = '#223'; x.font = '48px cursive'; x.fillText('Chapter one', 80, 140);
    return c.toDataURL('image/jpeg').split(',')[1]!;
  });
  await page.locator('[data-pick=scan]').setInputFiles({ name: 'page.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
  const crop = page.getByRole('dialog', { name: 'Page from photo' });
  await expect(crop.getByRole('radio', { name: 'One page' })).toBeChecked();
  await crop.getByRole('button', { name: 'Add page' }).click();
  await expect(crop).toBeHidden();
  await expect(page.locator('.where')).toHaveText('1 of 1'); // the empty first page is used
  const photoPage = book.getByRole('group', { name: 'Paper Pages, page 1' });
  await expect(photoPage.locator('.block.image img')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();

  // Nothing is sent until asked.
  await photoPage.locator('.block.image').click();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('group', { name: 'More' }).getByRole('button', { name: 'Read the text' }).click();
  const read = page.getByRole('dialog', { name: 'Read the text' });
  await expect(read).toContainText('The photo is sent to Google’s Gemma');
  expect(sent).toBe('');
  await read.getByRole('button', { name: 'Read it' }).click();
  await expect(read.getByLabel('Piece 2', { exact: true })).toHaveValue('Liked the [?] start');
  expect(JSON.parse(sent)).toMatchObject({ prompt: expect.stringMatching(/^Read the handwriting/), image: { type: 'image/jpeg' } });
  await noViolations(page, 'read the text');

  // Correct it, drop a piece, then add it.
  await read.getByLabel('Piece 2', { exact: true }).fill('Liked the slow start');
  await read.getByRole('button', { name: 'Remove piece 1' }).click();
  await read.getByRole('button', { name: 'Add as a new page' }).click();
  await expect(read).toBeHidden();
  await expect(page.locator('.where')).toHaveText('2 of 2');
  const textPage = book.getByRole('group', { name: 'Paper Pages, page 2' });
  await expect(textPage).toContainText('Liked the slow start');
  await expect(textPage.locator('mark.quote')).toHaveText('All we have to decide');
  await expect(textPage).not.toContainText('Chapter one');
  await expect(page.getByRole('status').filter({ hasText: /^Saved$/ })).toBeVisible();
});

test('a photo of an open notebook is cropped and split at the fold into two pages', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Open Pages', 'Book');
  await page.getByRole('link', { name: /Open Pages/ }).first().click();
  await page.getByRole('main').getByRole('link', { name: /Open notebook/ }).or(page.getByRole('main').getByRole('button', { name: /Open notebook/ })).first().click();
  const book = page.getByRole('region', { name: 'Open Pages' });
  await expect(book.getByRole('group', { name: 'Open Pages, page 1' })).toBeVisible();

  // A black table, a red left page (100–500) and a blue right page (500–900).
  const jpg = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1000; c.height = 600;
    const x = c.getContext('2d')!;
    x.fillStyle = '#000'; x.fillRect(0, 0, 1000, 600);
    x.fillStyle = '#f00'; x.fillRect(100, 0, 400, 600);
    x.fillStyle = '#00f'; x.fillRect(500, 0, 400, 600);
    return c.toDataURL('image/jpeg').split(',')[1]!;
  });
  const file = (name: string) => ({ name, mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') });
  await page.locator('[data-pick=scan]').setInputFiles([file('a.jpg'), file('b.jpg')]);

  const crop = page.getByRole('dialog', { name: /Page from photo · 1 of 2/ });
  await expect(crop.getByRole('radio', { name: 'Two pages' })).toBeChecked();
  await noViolations(page, 'crop a photo');

  // The left edge by dragging its corner, the right one with the arrow keys.
  const stage = (await crop.locator('.stage').boundingBox())!;
  const corner = crop.getByRole('button', { name: /Top left corner/ });
  const c = (await corner.boundingBox())!;
  const [cx, cy] = [c.x + c.width / 2, c.y + c.height / 2];
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + stage.width * 0.05, cy, { steps: 3 });
  await page.mouse.move(cx + stage.width * 0.12, cy, { steps: 3 });
  await page.mouse.up();
  await crop.getByRole('button', { name: /Top right corner/ }).focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
  await crop.getByRole('slider', { name: 'Fold between the pages' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await crop.getByRole('button', { name: 'Add two pages' }).click();

  // The second photo is left out.
  await page.getByRole('dialog', { name: /2 of 2/ }).getByRole('button', { name: 'Skip this photo' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('.where')).toContainText('of 2');
  await expect(page.getByRole('status').filter({ hasText: /^Saved$|^Added 2 pages/ })).toBeVisible();

  // Each side is its own page: only red on the left one, only blue on the right one.
  const colours = (n: number) => book.getByRole('group', { name: `Open Pages, page ${n}` }).locator('.block.image img').evaluate(async (el) => {
    const img = el as HTMLImageElement;
    await img.decode();
    const k = document.createElement('canvas');
    k.width = img.naturalWidth; k.height = img.naturalHeight;
    const x = k.getContext('2d')!;
    x.drawImage(img, 0, 0);
    return [0.05, 0.5, 0.95].map((s) => {
      const [r, , b] = x.getImageData(Math.floor(k.width * s), 50, 1, 1).data;
      return r! > 200 && b! < 60 ? 'red' : b! > 200 && r! < 60 ? 'blue' : 'other';
    });
  });
  expect(await colours(1)).toEqual(['red', 'red', 'red']);
  if (!(await book.getByRole('group', { name: 'Open Pages, page 2' }).isVisible())) await page.getByRole('button', { name: /Next/ }).click();
  expect(await colours(2)).toEqual(['blue', 'blue', 'blue']);

  // A page with something on it is kept; the next photo goes after it.
  await page.locator('[data-pick=scan]').setInputFiles(file('c.jpg'));
  const third = page.getByRole('dialog', { name: 'Page from photo' });
  await third.getByRole('radio', { name: 'One page' }).check();
  await third.getByRole('button', { name: 'Add page', exact: true }).click();
  await expect(page.locator('.where')).toContainText('of 3');
});
