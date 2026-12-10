import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { addItem, toast } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/library');
  await expect(page.getByRole('heading', { name: 'Your shelf is empty' })).toBeVisible();
});

test('add, then undo', async ({ page }) => {
  await addItem(page, 'Dune');
  await expect(toast(page)).toContainText('Added “Dune”');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: 'Your shelf is empty' })).toBeVisible();
});

test('a title is required', async ({ page }) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Add to shelf' }).click();
  await expect(page.getByText('Add a title.')).toBeVisible();
  await expect(page.getByLabel('Title')).toBeFocused();
});

test('a genre is required', async ({ page }) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Title').fill('Dune');
  await page.getByRole('button', { name: 'Add to shelf' }).click();
  await expect(page.getByText('Pick a genre, or add your own.')).toBeVisible();
  await expect(page.getByRole('group', { name: /^Genre/ })).toBeFocused();
  await page.getByRole('group', { name: /^Genre/ }).getByRole('button', { name: 'Science fiction' }).click();
  await page.getByRole('button', { name: 'Add to shelf' }).click();
  await expect(page.getByRole('dialog', { name: 'Add' })).toBeHidden();
});

test('edit an item', async ({ page }) => {
  await addItem(page, 'Dune');
  await page.getByRole('link', { name: /Dune/ }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('combobox', { name: 'Title' }).fill('Dune Messiah');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(toast(page)).toContainText('Saved');
  await expect(page.getByRole('heading', { name: 'Dune Messiah' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: /Dune Messiah/ })).toBeVisible();
});

test('delete, undo, then delete and restore from Recently deleted', async ({ page }) => {
  await addItem(page, 'Arrival', 'Movie');
  await page.getByRole('button', { name: 'Actions for Arrival' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(toast(page)).toContainText('Deleted “Arrival”');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('link', { name: /Arrival/ })).toBeVisible();

  await page.getByRole('button', { name: 'Actions for Arrival' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Recently deleted (1)' }).click();
  await page.getByRole('button', { name: 'Restore Arrival' }).click();
  await expect(toast(page)).toContainText('Restored “Arrival”');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('link', { name: /Arrival/ })).toBeVisible();
});

test('search and filter', async ({ page }) => {
  await addItem(page, 'Dune');
  await addItem(page, 'Arrival', 'Movie');
  await addItem(page, 'Pokémon Red', 'Game');

  const search = page.getByRole('searchbox', { name: 'Search your library' });
  await search.fill('pokemon');
  await expect(page.getByText('Showing 1 of 3')).toBeVisible();
  await expect(page.getByRole('link', { name: /Pokémon Red/ })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();

  await page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: 'Movie' }).click();
  await expect(page.getByText('Showing 1 of 3')).toBeVisible();
  await expect(page.getByRole('link', { name: /Arrival/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Dune/ })).toBeHidden();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page.getByRole('link', { name: /Dune/ })).toBeVisible();
});

test('export, then import into an empty library', async ({ page, browser }) => {
  await addItem(page, 'Dune');
  await addItem(page, 'Arrival', 'Movie');
  await page.getByRole('link', { name: 'Settings' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Back up (JSON)' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^consumed-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();
  const data = JSON.parse(readFileSync(file, 'utf8'));
  expect(data.items).toHaveLength(2);

  // A fresh browser profile: nothing stored yet.
  const ctx = await browser.newContext();
  const fresh = await ctx.newPage();
  await fresh.goto('/#/settings');
  await fresh.locator('input[type=file][accept*=json]').setInputFiles(file);
  await expect(fresh.getByText('2 new.')).toBeVisible();
  await fresh.getByRole('button', { name: 'Import 2 items' }).click();
  await expect(fresh.locator('.toast')).toContainText('Imported 2 items');
  await fresh.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(fresh.getByRole('link', { name: /Dune/ })).toBeVisible();

  // Importing the same file again adds nothing.
  await fresh.goto('/#/settings');
  await fresh.locator('input[type=file][accept*=json]').setInputFiles(file);
  await expect(fresh.getByText('0 new, 2 already in your library.')).toBeVisible();
  await ctx.close();
});

test('back button keeps filters', async ({ page }) => {
  await addItem(page, 'Dune');
  await addItem(page, 'Arrival', 'Movie');
  await page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: 'Movie' }).click();
  await page.getByRole('link', { name: /Arrival/ }).click();
  await page.goBack();
  await expect(page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: 'Movie' })).toHaveAttribute('aria-pressed', 'true');
});

test('link two items by hand, and the link reads right from both', async ({ page }) => {
  await addItem(page, 'Dune');
  await addItem(page, 'Dune Messiah');
  await page.getByRole('link', { name: /Dune Messiah/ }).click();
  const conn = page.getByRole('region', { name: 'Connections' });
  await conn.getByRole('button', { name: 'Link to something' }).click();
  await conn.getByLabel('This one').selectOption('prequel');
  await conn.getByLabel('Item in your library').fill('dune');
  await conn.getByRole('button', { name: /^Dune Book/ }).click();
  await expect(conn.getByRole('link', { name: 'Dune', exact: true })).toBeVisible();
  await expect(conn).toContainText('Follows');
  await conn.getByRole('link', { name: 'Dune', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Connections' })).toContainText('Followed by');
  await expect(page.getByRole('region', { name: 'Connections' }).getByRole('link', { name: 'Dune Messiah' })).toBeVisible();
});
