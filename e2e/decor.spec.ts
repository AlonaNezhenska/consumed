import { expect, test, type Page } from '@playwright/test';
import { addItem } from './helpers';

const saved = (page: Page) => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('consumed:shelf-decor') ?? '{}');
  return s.layouts?.[s.active]?.shelves?.['genre:Fantasy'] ?? [];
});

/** What the light on the first shelf looks like, as a string to compare. */
const lightNow = (page: Page) => page.locator('canvas.light').first().evaluate((c) => (c as HTMLCanvasElement).toDataURL());

/** A shelf with these decorations already on it. */
async function shelfWith(page: Page, pieces: object[], more: object = {}) {
  await page.goto('/#/library');
  await addItem(page, 'Lamplight');
  await page.goto('/#/shelf');
  await page.evaluate(([p, m]) => localStorage.setItem('consumed:shelf-decor', JSON.stringify({ active: 'My shelves', motion: false, layouts: { 'My shelves': { shelves: { 'genre:Fantasy': p } } }, ...m })), [pieces, more] as const);
  await page.reload();
  await expect(page.locator('.shelf-box').first()).toBeVisible();
}

test('a crystal lamp lights the shelf, and its settings are kept', async ({ page }) => {
  await shelfWith(page, []);
  await expect(page.locator('canvas.light')).toHaveCount(0);
  await page.getByRole('button', { name: 'Decorate' }).click();
  await page.getByRole('button', { name: 'Add Crystal lamp', exact: true }).click();
  await expect(page.locator('canvas.light')).toHaveCount(1);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.waitForTimeout(200);
  const first = await lightNow(page);

  await page.getByRole('slider', { name: 'Brightness' }).fill('0.5');
  await page.getByRole('slider', { name: 'Reach' }).fill('1.5');
  await page.getByRole('combobox', { name: 'Movement' }).selectOption('pulse');
  await page.getByRole('radio', { name: 'Blue' }).click();
  await expect.poll(() => lightNow(page)).not.toBe(first);

  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.poll(async () => (await saved(page)).length).toBe(2);
  await page.reload();
  const kept = await saved(page);
  for (const p of kept) expect(p).toMatchObject({ kind: 'crystals', glowIntensity: 0.5, glowRadius: 1.5, glowAnimation: 'pulse', glowColour: '#5fb0ff' });
  await expect(page.locator('canvas.light')).toHaveCount(1);
});

test('the light goes when it is switched off, and comes back', async ({ page }) => {
  await shelfWith(page, [{ uid: 'c1', kind: 'candle', row: 0, x: 40, y: 100 }]);
  await expect(page.locator('canvas.light')).toHaveCount(1);
  await page.getByRole('button', { name: 'Decorate' }).click();
  await page.getByRole('button', { name: /^Candle\. Drag/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Light off' }).click();
  await expect(page.locator('canvas.light')).toHaveCount(0);
  await expect(page.locator('.placed .sprite')).toBeVisible();
  await page.getByRole('button', { name: 'Light on' }).click();
  await expect(page.locator('canvas.light')).toHaveCount(1);
  // Moving the candle moves its light.
  await page.waitForTimeout(200);
  const before = await lightNow(page);
  await page.getByRole('button', { name: /^Candle\. Drag/ }).press('Shift+ArrowRight');
  await expect.poll(() => lightNow(page)).not.toBe(before);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.locator('canvas.light')).toHaveCount(0);
});

test('an old arrangement stays where it was, and lights keep still when moving details are off', async ({ page }) => {
  const old = [
    { uid: 'a', kind: 'cat', row: 0, x: 20, y: 100, scale: 1.2, rot: 5, layer: 'front' },
    { uid: 'b', kind: 'lantern', row: 0, x: 60, y: 100, scale: 1, rot: 0, layer: 'back' },
    { uid: 'c', kind: 'fairy-lights', row: 0, x: 50, y: 0, scale: 1, rot: 0, layer: 'front', color: '#a8d8ff' },
    { uid: 'd', kind: 'tea', row: 0, x: 80, y: 100, scale: 1, rot: 0, layer: 'front' },
  ];
  await shelfWith(page, old);
  await expect(page.locator('.placed')).toHaveCount(4);
  await expect(page.locator('.placed .art')).toHaveCount(4);
  expect(await saved(page)).toMatchObject(old);
  await page.waitForTimeout(300);
  const still = await lightNow(page);
  await page.waitForTimeout(900);
  expect(await lightNow(page)).toBe(still);
});

test('flames move, but not for people who ask for less movement', async ({ page }) => {
  await shelfWith(page, [{ uid: 'c1', kind: 'candle', row: 0, x: 40, y: 100 }], { motion: true });
  await page.waitForTimeout(300);
  const one = await lightNow(page);
  await expect.poll(() => lightNow(page)).not.toBe(one);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(300);
  const still = await lightNow(page);
  await page.waitForTimeout(900);
  expect(await lightNow(page)).toBe(still);
});

test('the buttons of a piece stay on the shelf, even at its edge', async ({ page }) => {
  await shelfWith(page, [{ uid: 'l', kind: 'candle', row: 0, x: 1, y: 60 }, { uid: 'r', kind: 'orb', row: 0, x: 99, y: 60 }]);
  await page.getByRole('button', { name: 'Decorate' }).click();
  for (const name of [/^Candle\. Drag/, /^Floating orb\. Drag/]) {
    await page.getByRole('button', { name }).focus();
    await page.keyboard.press('Enter');
    const box = (await page.locator('.mini').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
});

test('the shelf can show only the backs of things', async ({ page }) => {
  await page.goto('/#/library');
  for (const [title, type] of [['The Long Lamplit Evening of a Very Slow Reader', 'Book'], ['Harbour', 'Book'], ['Night Train', 'Movie']] as const) await addItem(page, title, type);
  await page.goto('/#/shelf');
  const button = page.getByRole('button', { name: 'Book spines' });
  const before = (await page.locator('.shelf-box .book').first().boundingBox())!;
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.book .back')).toHaveCount(3);
  const after = (await page.getByRole('link', { name: /Harbour/ }).boundingBox())!;
  expect(after.width).toBeLessThan(before.width);
  expect(after.height).toBeGreaterThan(after.width * 3);
  // Kept next time, and things still open from there.
  await page.reload();
  await expect(page.locator('.book .back')).toHaveCount(3);
  await page.getByRole('link', { name: /Harbour/ }).click();
  await expect(page.getByRole('heading', { name: 'Harbour' }).first()).toBeVisible();
});
