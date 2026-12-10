import { expect, test } from '@playwright/test';
import { addItem } from './helpers';

test('Back from a main page goes straight home, however many tabs were visited', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Dune');
  await page.goto('/#/');
  await page.getByRole('link', { name: 'Your shelf' }).click();
  const tabs = page.getByRole('navigation', { name: 'Ways to see your things' });
  for (const t of ['Pile', 'Collections', 'Universes', 'Shelf']) await tabs.getByRole('link', { name: t }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'consumed' })).toBeVisible();

  // From a single item, Back is one step: to the shelf, then home.
  await page.getByRole('link', { name: 'Your shelf' }).click();
  await page.getByRole('link', { name: /Dune/ }).first().click();
  await expect(page).toHaveURL(/#\/item\//);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/shelf/);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/$/);
});
