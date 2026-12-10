import { expect, test } from '@playwright/test';
import { addItem } from './helpers';

test('things in a group are reordered by dragging, or Control + arrow keys', async ({ page }) => {
  await page.goto('/#/library');
  const titles = ['Alpha Saga', 'Alpha Saga: Two', 'Alpha Saga: Three'];
  for (const t of titles) await addItem(page, t, 'Series');
  await page.goto('/#/shelf');
  await page.getByRole('button', { name: /Make a collection/ }).click();
  for (const t of titles) await page.getByRole('link', { name: new RegExp(`^${t}\\b(?!:)`) }).first().click();
  await page.getByRole('region', { name: 'Make a collection' }).getByRole('button', { name: 'Make the collection' }).click();
  await page.getByRole('button', { name: /a collection of 3/ }).click();
  const view = page.getByRole('dialog', { name: 'Alpha Saga' });
  await view.getByRole('button', { name: 'Edit collection' }).click();
  // No arrow buttons any more.
  await expect(view.getByRole('button', { name: /earlier|later/ })).toHaveCount(0);

  const list = view.getByRole('list', { name: 'In Alpha Saga' });
  const order = () => list.locator('.m-title').allTextContents();
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
  expect(await order()).toEqual(titles);

  // Drag the first past the last.
  const first = list.locator('.member').nth(0);
  const last = list.locator('.member').nth(2);
  const a = (await first.boundingBox())!;
  const b = (await last.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 3);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 3, { steps: 3 });
  await page.mouse.move(b.x + b.width * 0.85, b.y + b.height / 3, { steps: 8 });
  await page.mouse.up();
  await expect.poll(order).toEqual(['Alpha Saga: Two', 'Alpha Saga: Three', 'Alpha Saga']);
  // A drag isn't a tap: nothing got ticked.
  await expect(view.getByRole('checkbox', { checked: true })).toHaveCount(0);

  // Keyboard: Control + left arrow moves the focused one earlier.
  await list.getByRole('button', { name: /^Alpha Saga\b(?!:)/ }).focus();
  await page.keyboard.press('Control+ArrowLeft');
  await expect.poll(order).toEqual(['Alpha Saga: Two', 'Alpha Saga', 'Alpha Saga: Three']);
});

test('dragging something onto a collection on the shelf puts it in', async ({ page }) => {
  await page.goto('/#/library');
  for (const t of ['Beta One', 'Beta Two', 'Gamma Loose']) await addItem(page, t, 'Series');
  await page.goto('/#/shelf');
  await page.getByRole('button', { name: /Make a collection/ }).click();
  for (const t of ['Beta One', 'Beta Two']) await page.getByRole('link', { name: new RegExp(`^${t}\\b`) }).first().click();
  await page.getByRole('region', { name: 'Make a collection' }).getByRole('button', { name: 'Make the collection' }).click();
  const stack = page.getByRole('button', { name: /a collection of 2/ });
  await expect(stack).toBeVisible();

  const loose = page.getByRole('link', { name: /^Gamma Loose/ });
  const a = (await loose.boundingBox())!;
  const b = (await stack.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 3);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 - 15, a.y + a.height / 3, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();

  await expect(page.getByRole('button', { name: /a collection of 3/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Gamma Loose/ })).toHaveCount(0);
  await expect(page).toHaveURL(/#\/shelf/);
  await expect(page.getByText(/Added “Gamma Loose” to/)).toBeVisible();
});
