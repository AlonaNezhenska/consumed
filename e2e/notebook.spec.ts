import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { addItem, atPage, turnBack } from './helpers';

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
  await expect(page.getByRole('toolbar', { name: 'Notebook tools' }).getByRole('button')).toHaveText([/Write/, /Photo/, /Draw/, /Sticker/, /Select/, /Add page/]);
  await expect(page.locator('.dock').getByRole('button')).toHaveCount(6);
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
  await atPage(page, 1, 1);
  await page.locator('[data-pick=full]').setInputFiles(await photo(page, '#3a3'));
  await atPage(page, 2, 2);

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
  await atPage(page, 3, 3);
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
  await turnBack(page);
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

test('select many things at once: copy them to another page, move them, delete them', async ({ page }, info) => {
  await openNotebook(page);
  for (const [y, t] of [[0.4, 'Fiero'], [0.6, 'Naches']] as const) {
    await tapPage(page, 1, 0.2, y);
    await page.keyboard.type(t);
    await tapPage(page, 1, 0.5, 0.95);
  }
  await press(page, 'Draw');
  const r = (await pageArea(page, 1).boundingBox())!;
  await page.mouse.move(r.x + r.width * 0.3, r.y + r.height * 0.75);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.6, r.y + r.height * 0.78, { steps: 5 });
  await page.mouse.up();
  await press(page, 'Done');

  // A box around the two words and the drawing, not the title. On a phone it's drawn after pressing Select.
  const box = async (n: number, y1: number, y2: number) => {
    const a = (await pageArea(page, n).boundingBox())!;
    const [x1, x2] = [a.x + a.width * 0.04, a.x + a.width * 0.9];
    if (info.project.name === 'phone') {
      await press(page, 'Select');
      const cdp = await page.context().newCDPSession(page);
      const p = (i: number) => [{ x: x1 + ((x2 - x1) * i) / 6, y: a.y + a.height * (y1 + ((y2 - y1) * i) / 6) }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p(0) });
      for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: p(i) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(x1, a.y + a.height * y1);
      await page.mouse.down();
      await page.mouse.move(x2, a.y + a.height * y2, { steps: 6 });
      await page.screenshot({ path: 'test-results/select-box.png' });
      await page.mouse.up();
    }
  };
  await box(1, 0.34, 0.85);
  const tools = page.getByRole('group', { name: 'Selected things' });
  await expect(tools).toContainText('3 things');
  await expect(pageArea(page, 1).locator('.block.picked')).toHaveCount(2);
  await noViolations(page, 'selected things');
  await page.screenshot({ path: `test-results/select-${info.project.name}.png` });

  // Copy, new page, paste: the same places, and the first page still has its own.
  const place = (n: number, t: string) => pageArea(page, n).locator('.block', { hasText: t }).evaluate((e) => [(e as HTMLElement).style.left, (e as HTMLElement).style.top]);
  const was = await place(1, 'Naches');
  await press(tools, 'Copy');
  await press(page, 'Add page');
  await page.getByRole('button', { name: /^Blank page/ }).click();
  await page.screenshot({ path: `test-results/paste-${info.project.name}.png` });
  await press(page, 'Paste 3 things here');
  await expect(pageArea(page, 2).locator('.block.picked')).toHaveCount(2);
  await expect(pageArea(page, 2).locator('svg.ink path:not(.glow)')).toHaveCount(1);
  expect(await place(2, 'Naches')).toEqual(was);

  // Still picked: drag them together, then undo that.
  const b = (await pageArea(page, 2).locator('.block', { hasText: 'Naches' }).boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 20, b.y + b.height / 2 - 60, { steps: 5 });
  await page.mouse.up();
  const c = (await pageArea(page, 2).locator('.block', { hasText: 'Naches' }).boundingBox())!;
  expect(Math.round(b.y - c.y)).toBeGreaterThan(50);
  await undo(page).click();
  expect(await place(2, 'Naches')).toEqual(was);

  // Everything, moved to page 1; one undo brings it back.
  await press(page, 'Done');
  await press(page, 'Select');
  await press(page, 'Select all');
  await press(tools, 'Move to…');
  const to = page.getByRole('dialog', { name: 'Move to which page?' });
  await noViolations(page, 'move to');
  await press(to, 'Go to page 1');
  await atPage(page, 1, 2);
  await expect(pageArea(page, 1).locator('.block', { hasText: 'Fiero' })).toHaveCount(2);
  await undo(page).click();
  await expect(pageArea(page, 1).locator('.block', { hasText: 'Fiero' })).toHaveCount(1);

  // Keys: all, delete, undo.
  await turnBack(page);
  await page.keyboard.press('Control+a');
  await expect(tools).toContainText('4 things');
  await page.keyboard.press('Delete');
  await expect(pageArea(page, 1).locator('.block')).toHaveCount(0);
  await page.locator('.dock').getByRole('button', { name: 'Undo' }).click();
  await expect(pageArea(page, 1).locator('.block')).toHaveCount(3);
  await isSaved(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('an empty page can be deleted right there, and brought back', async ({ page }) => {
  await openNotebook(page);
  const gone = page.getByRole('button', { name: /^Delete empty page/ });
  await expect(gone).toHaveCount(0); // the only page stays
  await press(page, 'Add page');
  await page.getByRole('button', { name: /^Blank page/ }).click();
  await gone.click();
  await atPage(page, 1, 1);
  await expect(gone).toHaveCount(0);
  await page.locator('.dock').getByRole('button', { name: 'Undo' }).click();
  await atPage(page, 2, 2);
  // Not offered once something is on it.
  await tapPage(page, 2, 0.2, 0.4);
  await page.keyboard.type('Kept');
  await tapPage(page, 2, 0.5, 0.9);
  await expect(page.getByRole('toolbar', { name: 'Notebook tools' })).toBeVisible();
  await expect(gone).toHaveCount(0);

  // Two pages side by side: only the empty one of the two goes.
  await press(page, 'Notebook settings');
  await press(page, 'One page');
  await press(page.getByRole('dialog'), 'Done');
  await turnBack(page);
  await press(page, 'Add page');
  await page.getByRole('button', { name: /^Blank page/ }).click();
  await expect(where(page)).toHaveText('2 of 3');
  await press(page, 'Notebook settings');
  await press(page, 'Two pages');
  await press(page.getByRole('dialog'), 'Done');
  await expect(where(page)).toContainText('1–2 of');
  await gone.click();
  await expect(pageArea(page, 2)).toContainText('Kept');
  await isSaved(page);
});

test('two pages show side by side when there is room, unless you choose one', async ({ page }, info) => {
  const wide = info.project.name === 'desktop';
  await openNotebook(page);
  await expect(where(page)).toHaveText('1 of 1');
  await press(page, 'Add page');
  await page.getByRole('button', { name: /^Blank page/ }).click();
  await expect(where(page)).toHaveText(wide ? '1–2 of 2' : '2 of 2');
  await expect(pageArea(page, 2)).toBeVisible();
  await expect(pageArea(page, 1)).toHaveCount(wide ? 1 : 0);
  await tapPage(page, 2, 0.2, 0.4);
  await page.keyboard.type('On the right');
  await tapPage(page, 2, 0.5, 0.9);
  await expect(pageArea(page, 2)).toContainText('On the right');
  await isSaved(page);
  await page.screenshot({ path: `test-results/two-pages-${info.project.name}.png` });
  if (!wide) return;

  // A full spread gets a pair of pages; a free right side gets one.
  await press(page, 'Add page');
  await page.getByRole('button', { name: /^Two blank pages/ }).click();
  await expect(where(page)).toHaveText('3–4 of 4');
  await page.getByRole('button', { name: /^Delete empty pages/ }).click();
  await expect(where(page)).toHaveText('1–2 of 2');

  // One page when the window gets narrow, two again when it's wide.
  await page.setViewportSize({ width: 600, height: 800 });
  await expect(where(page)).toHaveText(/^[12] of 2$/);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(where(page)).toHaveText('1–2 of 2');

  // Choosing one page is remembered.
  await press(page, 'Notebook settings');
  await expect(page.getByRole('button', { name: 'Two pages', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await press(page, 'One page');
  await press(page.getByRole('dialog'), 'Done');
  await page.reload();
  await expect(where(page)).toHaveText(/^[12] of 2$/);
});

test('a sideways photo of an open notebook can be turned all the way and put over two pages', async ({ page }) => {
  await openNotebook(page);
  // Taken sideways: the left page (red) is at the bottom, the right one (blue) at the top.
  const data = await page.evaluate(() => {
    const k = document.createElement('canvas');
    [k.width, k.height] = [600, 800];
    const x = k.getContext('2d')!;
    x.fillStyle = '#00f'; x.fillRect(0, 0, 600, 400);
    x.fillStyle = '#f00'; x.fillRect(0, 400, 600, 400);
    return k.toDataURL('image/jpeg').split(',')[1]!;
  });
  await page.locator('[data-pick=full]').setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') });
  const img = (n: number) => pageArea(page, n).locator('.block.image');
  await expect(img(1)).toHaveCount(1);
  const size = (n: number) => img(n).locator('img').evaluate(async (el) => {
    const i = el as HTMLImageElement;
    await i.decode();
    const k = document.createElement('canvas');
    [k.width, k.height] = [i.naturalWidth, i.naturalHeight];
    const x = k.getContext('2d')!;
    x.drawImage(i, 0, 0);
    const at = (s: number) => { const [r, , b] = x.getImageData(Math.floor(k.width * s), k.height / 2, 1, 1).data; return r! > 200 && b! < 60 ? 'red' : b! > 200 && r! < 60 ? 'blue' : 'other'; };
    return { wide: k.width > k.height, left: at(0.1), right: at(0.9) };
  });

  // Tilting goes on past 45°, all the way to upright; quick taps all count.
  await img(1).click();
  const right = page.getByRole('button', { name: 'Rotate right' });
  for (let i = 0; i < 18; i++) await right.click();
  await expect.poll(() => img(1).evaluate((e) => e.style.transform)).toBe('rotate(0deg)');
  expect(await size(1)).toEqual({ wide: true, left: 'red', right: 'blue' });
  await undo(page).click();
  await expect.poll(async () => (await size(1)).wide).toBe(false);

  // Or a quarter turn in one tap, and over both pages.
  await img(1).click();
  const over = page.getByRole('button', { name: 'Over two pages', exact: true });
  if (!(await over.isVisible())) await press(page, 'More');
  await over.click();
  const crop = page.getByRole('dialog', { name: 'Crop photo' });
  await expect(crop.getByRole('radio', { name: 'Two pages' })).toBeChecked();
  await press(crop, 'Turn');
  await expect.poll(() => crop.locator('img').evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(800);
  await noViolations(page, 'over two pages');
  await page.screenshot({ path: `test-results/turn-${test.info().project.name}.png` });
  await press(crop, 'Put on two pages');
  await expect(crop).toBeHidden();
  await atPage(page, 1, 2);
  expect(await size(1)).toMatchObject({ left: 'red', right: 'red' });
  await page.screenshot({ path: `test-results/spread-${test.info().project.name}.png` });
  if (test.info().project.name === 'phone') await page.getByRole('button', { name: /Next/ }).click();
  expect(await size(2)).toMatchObject({ left: 'blue', right: 'blue' });
  await isSaved(page);
  await page.reload();
  await expect(where(page)).toContainText('of 2');

  // Undo is kept until you leave; a new photo of an open notebook gets a pair of its own.
  await page.locator('[data-pick=scan]').setInputFiles({ name: 'p.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') });
  const scan = page.getByRole('dialog', { name: 'Page from photo' });
  await expect(scan.getByRole('radio', { name: 'One page' })).toBeChecked();
  await press(scan, 'Turn');
  await expect(scan.getByRole('radio', { name: 'Two pages' })).toBeChecked(); // now it's wide
  await press(scan, 'Add two pages');
  await expect(where(page)).toContainText('of 4');
  if (test.info().project.name === 'desktop') {
    await atPage(page, 3, 4);
    expect(await size(3)).toMatchObject({ left: 'red', right: 'red' });
    expect(await size(4)).toMatchObject({ left: 'blue', right: 'blue' });
  }
  await isSaved(page);
});
