import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { addItem, fromMenu, openShelfView, pickGenre, toast } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/library');
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
});

test('add, then undo', async ({ page }) => {
  await addItem(page, 'Dune');
  await expect(toast(page)).toContainText('Added “Dune”');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
});

test('a title is required', async ({ page }) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Add a title.')).toBeVisible();
  await expect(page.getByLabel('Title')).toBeFocused();
});

test('a title is enough; without a genre it waits on “Not sorted yet”', async ({ page }) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Title').fill('Dune');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog', { name: 'Add' })).toBeHidden();
  await page.goto('/#/shelf');
  await expect(page.getByRole('heading', { name: /Not sorted yet/ })).toBeVisible();
});

test('subgenres stand together on their genre’s shelf, named on its edge', async ({ page }) => {
  for (const [title, genre] of [['Dune', 'Science fiction'], ['Neuromancer', 'Cyberpunk'], ['Snow Crash', 'Cyberpunk'], ['Emma', 'Romance']] as const) {
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Add' });
    await sheet.getByLabel('Title').fill(title);
    await pickGenre(sheet, genre);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
  }
  await page.goto('/#/shelf');
  await expect(page.locator('.shelf h2')).toHaveText([/Science fiction 3/, /Romance 1/]);
  const scifi = page.getByRole('region', { name: /Science fiction/ });
  await expect(scifi.locator('.book').first()).toContainText('Dune');
  await expect(scifi.getByText('Cyberpunk', { exact: true }).first()).toBeVisible();

  // The same one place to pick shows both, and search finds both by the genre's name.
  await scifi.getByRole('link', { name: /Neuromancer/ }).click();
  await expect(page.getByText('Science fiction › Cyberpunk')).toBeVisible();
  await page.goto('/#/library');
  await page.getByRole('searchbox', { name: 'Search your library' }).fill('science fiction');
  await expect(page.getByText('Showing 3 of 4')).toBeVisible();

  // Filters on the shelf are still there after looking at something.
  await page.goto('/#/shelf');
  await page.getByRole('searchbox', { name: 'Search your shelf' }).fill('cyber');
  await expect(page.locator('.shelf .book')).toHaveCount(2);
  await page.getByRole('link', { name: /Snow Crash/ }).click();
  await page.goBack();
  await expect(page.locator('.shelf .book')).toHaveCount(2);
  await openShelfView(page);
  await expect(page.getByLabel('Shelves by')).toHaveValue('genre');
});

test('your own genre can stand on another’s shelf', async ({ page }) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill('Psalm for the Wild-Built');
  await sheet.getByText('More details').click();
  const genre = sheet.getByRole('group', { name: /^Genre/ });
  await genre.getByRole('searchbox').fill('Tea monk');
  await genre.getByRole('button', { name: /Add “Tea monk”/ }).click();
  await genre.getByLabel(/Where does/).selectOption('Science fiction');
  await genre.getByRole('button', { name: 'Add genre' }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await page.goto('/#/shelf');
  await expect(page.getByRole('region', { name: /Science fiction/ }).getByText('Tea monk')).toBeVisible();
});

test('manga and anime are types, kept as books and series underneath', async ({ page }) => {
  await addItem(page, 'One Piece', 'Manga');
  await addItem(page, 'Frieren', 'Anime');
  await addItem(page, 'Dune');
  await page.getByRole('group', { name: 'Filters' }).getByRole('button', { name: 'Manga' }).click();
  await expect(page.getByText('Showing 1 of 3')).toBeVisible();
  await page.getByRole('link', { name: /One Piece/ }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('radio', { name: 'Manga', exact: true })).toBeChecked();
  await page.getByRole('radio', { name: 'Book', exact: true }).dispatchEvent('click');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Manga', { exact: true })).toHaveCount(0);
});

test('a status change can be undone', async ({ page }) => {
  await addItem(page, 'Dune');
  await page.getByRole('link', { name: /Dune/ }).click();
  const status = page.getByRole('radiogroup', { name: 'Status' });
  await status.getByRole('radio', { name: 'Stopped' }).click();
  await expect(status.getByRole('radio', { name: 'Stopped' })).toHaveAttribute('aria-checked', 'true');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(status.getByRole('radio', { name: 'Finished' })).toHaveAttribute('aria-checked', 'true');
});

test('a backup with a collection comes back whole', async ({ page }) => {
  const item = (n: number, title: string) => ({ id: `7d0b5d3e-1111-4222-8333-94445555666${n}`, type: 'book', title, genre: 'Romantasy', tags: ['slow burn'], status: 'finished', dateFinished: '2026-01-01', createdAt: n, updatedAt: n });
  const backup = { app: 'consumed', schemaVersion: 4, exportedAt: '2026-12-10T00:00:00.000Z', items: [item(1, 'Fourth Wing'), item(2, 'Iron Flame')], groups: [{ id: '7d0b5d3e-1111-4222-8333-944455556669', name: 'Dragons', itemIds: [item(1, '').id, item(2, '').id], createdAt: 1, updatedAt: 1 }] };
  await page.goto('/#/settings');
  await page.locator('input[type=file][accept*=json]').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByRole('button', { name: 'Import 2 items' }).click();
  await expect(toast(page)).toContainText('Imported 2 items');
  await page.goto('/#/shelf');
  // An old Romantasy library needs nothing done to it: it stands with Fantasy.
  await expect(page.getByRole('heading', { name: /^Fantasy/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Dragons.*a collection of 2/ })).toBeVisible();
  // Old tags are still found, though they're not shown.
  await page.goto('/#/library');
  await page.getByRole('searchbox', { name: 'Search your library' }).fill('slow burn');
  await expect(page.getByText('Showing 2 of 2')).toBeVisible();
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
  await fromMenu(page, 'Settings');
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
  await fresh.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click();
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

test('a spreadsheet can update the genres of things you have, with Undo', async ({ page }) => {
  const item = { id: '7d0b5d3e-1111-4222-8333-944455556661', type: 'book', title: 'Neuromancer', genre: 'Drama', tags: [], status: 'finished', dateFinished: '2026-01-01', createdAt: 1, updatedAt: 1 };
  await page.goto('/#/settings');
  const input = page.locator('input[type=file][accept*=json]');
  await input.setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'consumed', schemaVersion: 4, items: [item, { ...item, id: '7d0b5d3e-1111-4222-8333-944455556662', title: 'Count Zero' }] })) });
  await page.getByRole('button', { name: 'Import 2 items' }).click();
  await expect(toast(page)).toContainText('Imported 2 items');

  await input.setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from('type,title,dateFinished,genre,collection\r\nbook,Neuromancer,2026-01-01,Cyberpunk,Sprawl\r\n') });
  // Nothing is taken from the file until you say so.
  await expect(page.getByRole('button', { name: 'Update', exact: true })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Genre on 1 item' }).check();
  await page.getByRole('checkbox', { name: 'Put 1 item in 1 collection' }).check();
  await page.getByText('See what changes').click();
  await expect(page.getByText('Neuromancer: Drama → Science fiction › Cyberpunk')).toBeVisible();
  await expect(page.getByText('Neuromancer: no collection → Sprawl')).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('.preview').analyze();
  expect(axe.violations).toEqual([]);
  await page.getByRole('button', { name: 'Update 1 item' }).click();
  await expect(toast(page)).toContainText('Updated 1 item');
  await toast(page).getByRole('button', { name: 'Undo' }).click();
  await expect(toast(page)).toContainText('Put 1 item back');

  // Only the collection this time: it has Undo as well.
  await input.setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from('type,title,dateFinished,collection\r\nbook,Neuromancer,2026-01-01,Sprawl\r\nbook,Count Zero,2026-01-01,Sprawl\r\n') });
  await page.getByRole('checkbox', { name: 'Put 2 items in 1 collection' }).check();
  await page.getByRole('button', { name: 'Update 2 items' }).click();
  await expect(toast(page)).toContainText('Updated 2 items');
  await expect(toast(page).getByRole('button', { name: 'Undo' })).toBeVisible();
  await page.goto('/#/collections');
  await expect(page.getByRole('list', { name: 'Your collections' })).toContainText('Sprawl');

  // A dash takes things out again, and what's left alone isn't a collection.
  await page.goto('/#/settings');
  await input.setInputFiles({ name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from('type,title,collection\r\nbook,Neuromancer,-\r\n') });
  await page.getByRole('checkbox', { name: 'Take 1 item out of its collection' }).check();
  await page.getByRole('button', { name: 'Update 1 item' }).click();
  await page.goto('/#/collections');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Your collections' })).toHaveCount(0);
  await page.goto('/#/shelf');
  await expect(page.getByRole('heading', { name: /^Drama/ })).toBeVisible();
});
