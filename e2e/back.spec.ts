import { expect, test } from '@playwright/test';
import { addItem } from './helpers';

test('Back from a main page goes straight home, however many tabs were visited', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Dune');
  await page.goto('/#/');
  const bar = page.getByRole('navigation', { name: 'Main' });
  await bar.getByRole('link', { name: 'Library' }).click();
  const tabs = page.getByRole('navigation', { name: 'Library' });
  for (const t of ['Pile', 'Collections', 'Universes', 'All']) await tabs.getByRole('link', { name: t }).click();
  for (const t of ['Shelf', 'Notebook', 'Library', 'Shelf']) await bar.getByRole('link', { name: t }).click();
  await expect(bar.getByRole('link', { name: 'Shelf' })).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'consumed' })).toBeVisible();

  // From a single item, Back is one step: to the shelf, then home.
  await bar.getByRole('link', { name: 'Shelf' }).click();
  await page.getByRole('link', { name: /Dune/ }).first().click();
  await expect(page).toHaveURL(/#\/item\//);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/shelf/);
  await bar.getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL(/#\/$/);
});
