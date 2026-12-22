import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { addItem } from './helpers';

const TITLE = 'Calm Pages';
const press = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true }).click();
const pageArea = (page: Page, n: number) => page.getByRole('group', { name: `${TITLE}, page ${n}` });
const where = (page: Page) => page.locator('.where');
const undo = (page: Page) => page.locator('.shell > header').getByRole('button', { name: 'Undo' });
const redo = (page: Page) => page.locator('.shell > header').getByRole('button', { name: 'Redo' });
const isSaved = (page: Page) => expect(page.locator('.saved')).toHaveText('Saved');

async function noViolations(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.help}`)).toEqual([]);
}

async function openNotebook(page: Page) {
  await page.goto('/#/library');
  await addItem(page, TITLE);
  await page.getByRole('link', { name: new RegExp(TITLE) }).first().click();
  await page.getByRole('main').getByRole('link', { name: /Open notebook/ }).or(page.getByRole('main').getByRole('button', { name: /Open notebook/ })).first().click();
  await expect(pageArea(page, 1)).toBeVisible();
  await page.waitForTimeout(700); // the cover opening
}

/** Taps a spot, given as shares of the page, that nothing covers. */
async function tapPage(page: Page, n: number, x: number, y: number) {
  const r = (await pageArea(page, n).boundingBox())!;
  await page.mouse.click(r.x + r.width * x, r.y + r.height * y);
}

async function photo(page: Page, colour: string, w = 600, h = 800) {
  const data = await page.evaluate(([c, w, h]) => {
    const k = document.createElement('canvas');
    k.width = w as number; k.height = h as number;
    const x = k.getContext('2d')!;
    x.fillStyle = c as string; x.fillRect(0, 0, k.width, k.height);
    return k.toDataURL('image/jpeg').split(',')[1]!;
  }, [colour, w, h]);
  return { name: 'p.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') };
}

test('a notebook is calm until you pick something, and a tap starts writing', async ({ page }) => {
  await openNotebook(page);
  await expect(page.getByRole('toolbar', { name: 'Notebook tools' }).getByRole('button')).toHaveText([/Write/, /Photo/, /Draw/, /Sticker/, /Add page/]);
  await expect(page.locator('.dock').getByRole('button')).toHaveCount(5);
  await noViolations(page, 'notebook');

  await tapPage(page, 1, 0.2, 0.6);
  const box = pageArea(page, 1).locator('.text.editing');
  await expect(box).toBeFocused();
  await page.keyboard.type('Straight onto the page');
  await expect(page.getByRole('group', { name: 'Text options' })).toBeVisible();
  await noViolations(page, 'text options');
  await press(page, 'Bigger text');
  await expect(box).toBeFocused(); // formatting doesn't end writing

  // Tapping outside puts the tools away; another tap starts a new box in the same style.
  await tapPage(page, 1, 0.5, 0.93);
  await expect(page.getByRole('group', { name: 'Text options' })).toHaveCount(0);
  const before = await pageArea(page, 1).locator('.block').count();
  await tapPage(page, 1, 0.2, 0.8);
  await expect(pageArea(page, 1).locator('.text.editing')).toHaveClass(/size-4/);
  // Left empty, it isn't kept, and there is nothing extra to undo.
  await tapPage(page, 1, 0.5, 0.95);
  await expect(pageArea(page, 1).locator('.block')).toHaveCount(before);
  await undo(page).click();
  await expect(pageArea(page, 1).locator('.size-3')).toHaveText('Straight onto the page');
  await undo(page).click();
  await expect(pageArea(page, 1)).not.toContainText('Straight onto the page');
  await expect(undo(page)).toBeDisabled();
  await redo(page).click();
  await expect(pageArea(page, 1)).toContainText('Straight onto the page');

  // The Write button does the same, and it's all there after a reload.
  await press(page, 'Write');
  await page.keyboard.type('Second thought');
  await isSaved(page);
  await page.reload();
  await expect(pageArea(page, 1)).toContainText('Straight onto the page');
  await expect(pageArea(page, 1)).toContainText('Second thought');
});

test('photos go where they fit, and deleting anything can be undone', async ({ page }) => {
  await openNotebook(page);
  // A full page uses the empty page, then adds one.
  await press(page, 'Photo');
  await expect(page.getByRole('button', { name: /^Full page/ })).toContainText('Fills this empty page');
  await page.locator('[data-pick=full]').setInputFiles(await photo(page, '#a33'));
  await expect(pageArea(page, 1).locator('.block.image')).toHaveCount(1);
  await expect(where(page)).toHaveText('1 of 1');
  await page.locator('[data-pick=full]').setInputFiles(await photo(page, '#3a3'));
  await expect(where(page)).toHaveText('2 of 2');

  // One next to what's there; crop it, delete it, get it back.
  await page.locator('[data-pick=here]').setInputFiles(await photo(page, '#33a', 800, 600));
  await expect(pageArea(page, 2).locator('.block.image')).toHaveCount(2);
  await expect(page.getByRole('group', { name: 'Photo options' })).toBeVisible();
  await press(page, 'Crop');
  const crop = page.getByRole('dialog', { name: 'Crop photo' });
  await crop.getByRole('button', { name: /Top left corner/ }).focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  await noViolations(page, 'crop');
  await press(crop, 'Crop');
  await expect(crop).toBeHidden();
  await expect.poll(() => pageArea(page, 2).locator('.block.selected img').evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeLessThan(790);
  await press(page, 'More');
  await press(page, 'Delete');
  await expect(pageArea(page, 2).locator('.block.image')).toHaveCount(1);
  await page.locator('.dock').getByRole('button', { name: 'Undo' }).click();
  await expect(pageArea(page, 2).locator('.block.image')).toHaveCount(2);

  // All pages: duplicate, reorder, delete, undo.
  await where(page).click();
  const all = page.getByRole('dialog', { name: 'All pages' });
  await expect(all.locator('.item')).toHaveCount(2);
  await noViolations(page, 'all pages');
  const photos = () => all.locator('.item').evaluateAll((els) => els.map((e) => e.querySelectorAll('.block.image').length));
  await press(all, 'Options for page 2');
  await press(all, 'Duplicate');
  expect(await photos()).toEqual([1, 2, 2]);
  await press(all, 'Options for page 1');
  await press(all, 'Move later');
  expect(await photos()).toEqual([2, 1, 2]);
  const grip = (await all.locator('.grip').nth(1).boundingBox())!;
  const last = (await all.locator('.item').nth(2).boundingBox())!;
  await page.mouse.move(grip.x + 8, grip.y + 12);
  await page.mouse.down();
  await page.mouse.move(last.x + last.width / 2, last.y + 40, { steps: 6 });
  await page.mouse.up();
  expect(await photos()).toEqual([2, 2, 1]);
  await press(all, 'Options for page 3');
  await press(all, 'Delete');
  expect(await photos()).toEqual([2, 2]);
  await press(all, 'Undo');
  expect(await photos()).toEqual([2, 2, 1]);
  await press(all, 'Go to page 3');
  await expect(where(page)).toHaveText('3 of 3');
  await isSaved(page);
});

test('notebook settings are kept for that notebook and go into the backup', async ({ page }) => {
  await openNotebook(page);
  await press(page, 'Notebook settings');
  const d = page.getByRole('dialog', { name: 'Notebook settings' });
  await noViolations(page, 'notebook settings');
  await press(d.getByRole('group', { name: 'Paper for new pages' }), 'Lines');
  await press(d.getByRole('group', { name: 'Cover colour' }), 'Navy');
  await press(d.getByRole('group', { name: 'Paper pattern' }), 'Dots');
  await press(d, 'Done');
  await expect(pageArea(page, 1)).toHaveClass(/paper-dots/);
  await press(page, 'Add page');
  await page.getByRole('button', { name: /^Blank page/ }).click();
  await expect(pageArea(page, 2)).toHaveClass(/paper-lines/);
  await press(page, 'Notebook settings');
  await press(d, 'Use this paper on every page');
  await page.getByRole('button', { name: /Previous/ }).click();
  await expect(pageArea(page, 1)).toHaveClass(/paper-lines/);
  await isSaved(page);
  await page.reload();
  await press(page, 'Notebook settings');
  await expect(d.getByRole('group', { name: 'Cover colour' }).getByRole('button', { name: 'Navy' })).toHaveAttribute('aria-pressed', 'true');
  await press(d, 'Done');

  await page.goto('/#/settings');
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Back up (JSON)')]);
  const file = JSON.parse(await readFile(await download.path(), 'utf8')) as { shared: { notebooks: Record<string, unknown> } };
  expect(Object.values(file.shared.notebooks)).toEqual([expect.objectContaining({ cover: 'navy', paper: 'lines' })]);
});

test('find a page by the title of what it is about, or by what you wrote', async ({ page }) => {
  await openNotebook(page);
  await tapPage(page, 1, 0.2, 0.6);
  await page.keyboard.type('A lighthouse at night');
  await isSaved(page);
  await page.goto('/#/notebook');
  await press(page, 'Find a page');
  const all = page.getByRole('dialog', { name: 'All pages' });
  const search = all.getByRole('searchbox');
  await search.fill('nothing like this');
  await expect(all.getByRole('status')).toHaveText('No page with those words.');
  await search.fill('calm');
  await expect(all.locator('.item')).toHaveCount(1);
  await search.fill('lighthouse');
  await expect(all.locator('.snippet')).toContainText('lighthouse at night');
  await press(all, `Go to ${TITLE}, page 1`);
  await expect(all).toBeHidden();
});

test('by touch: tap to pick up, drag to move, drag the corner to resize', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch screens');
  await openNotebook(page);
  await page.locator('[data-pick=here]').setInputFiles(await photo(page, '#33a', 800, 600));
  const img = pageArea(page, 1).locator('.block.image');
  await expect(img).toHaveClass(/selected/);
  const cdp = await page.context().newCDPSession(page);
  const drag = async (x: number, y: number, dx: number, dy: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const at = async () => (await img.boundingBox())!;
  const a = await at();
  await drag(a.x + a.width / 2, a.y + a.height / 2, 30, 90);
  const b = await at();
  expect(Math.round(b.y - a.y)).toBeGreaterThan(70);
  const dot = (await img.locator('.resize').boundingBox())!;
  await drag(dot.x + dot.width / 2, dot.y + dot.height / 2, 50, 20);
  expect((await at()).width).toBeGreaterThan(b.width + 20);
  // Each drag is one step.
  await undo(page).click();
  expect(Math.abs((await at()).width - b.width)).toBeLessThan(2);
  await undo(page).click();
  expect(Math.abs((await at()).y - a.y)).toBeLessThan(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('a newer copy from another device shows in an open notebook, and undo goes back', async ({ page }) => {
  await openNotebook(page);
  await tapPage(page, 1, 0.2, 0.6);
  await page.keyboard.type('Written here');
  await tapPage(page, 1, 0.5, 0.95);
  await isSaved(page);
  // What sync does: puts the newer copy in the library.
  await page.evaluate(async (title) => {
    const name = (await indexedDB.databases()).map((d) => d.name!).find((n) => /consumed/i.test(n))!;
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const t = db.transaction('items', 'readwrite');
    const s = t.objectStore('items');
    const all = s.getAll();
    all.onsuccess = () => {
      const it = all.result.find((i) => i.title === title);
      for (const b of it.notebook[0].blocks) if (b.runs?.[0]?.t === 'Written here') b.runs = [{ t: 'Changed elsewhere' }];
      it.updatedAt = Date.now() + 1000;
      s.put(it);
    };
    await new Promise((r) => (t.oncomplete = r));
    db.close();
  }, TITLE);
  // Any refresh of the library brings it in; changing the cover makes one.
  await press(page, 'Notebook settings');
  await press(page.getByRole('group', { name: 'Cover colour' }), 'Navy');
  await press(page.getByRole('dialog'), 'Done');
  await expect(pageArea(page, 1)).toContainText('Changed elsewhere');
  await undo(page).click();
  await expect(pageArea(page, 1)).toContainText('Written here');
});
