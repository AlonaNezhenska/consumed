import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addItem, openShelfView, pickGenre } from './helpers';

test('group things on the shelf, open the group, divide it, combine it and ungroup', async ({ page }) => {
  await page.goto('/#/library');
  for (const t of ['Adventure Time', 'Adventure Time: Distant Lands', 'Adventure Time: Fionna and Cake', 'Adventure Time: Islands']) await addItem(page, t, 'Series');
  await page.goto('/#/shelf');

  // Choose four, group them; the name is suggested from what the titles share.
  await page.getByRole('button', { name: /Make a collection/ }).click();
  for (const t of ['Adventure Time', 'Adventure Time: Distant Lands', 'Adventure Time: Fionna and Cake', 'Adventure Time: Islands']) {
    await page.getByRole('link', { name: new RegExp(`^${t}\\b(?!:)`) }).first().click();
  }
  const bar = page.getByRole('region', { name: 'Make a collection' });
  await expect(bar).toContainText('4 chosen');
  await expect(bar.getByLabel('Name for the collection')).toHaveAttribute('placeholder', 'Adventure Time');
  await bar.getByRole('button', { name: 'Make the collection' }).click();

  // One stack now, standing where the four were.
  const stack = page.getByRole('button', { name: /a collection of 4/ });
  await expect(stack).toBeVisible();
  await expect(page.getByRole('link', { name: /Distant Lands/ })).toHaveCount(0);
  // The shelf still counts the four series, not one stack.
  await expect(page.locator('h2 .count')).toHaveText(['4']);

  await stack.click();
  const view = page.getByRole('dialog', { name: 'Adventure Time' });
  await expect(view.getByRole('list', { name: 'In Adventure Time' }).getByRole('listitem')).toHaveCount(4);
  // Let the pieces finish flying out first: mid-flight they're faded.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
  const { violations } = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // Divide: two of them become a collection of their own. One alone couldn't.
  await view.getByRole('button', { name: 'Edit collection' }).click();
  await view.getByRole('checkbox', { name: 'Select Adventure Time: Fionna and Cake' }).check();
  await expect(view.getByLabel('Name for the new collection')).toHaveCount(0);
  await view.getByRole('checkbox', { name: 'Select Adventure Time: Islands' }).check();
  await view.getByLabel('Name for the new collection').fill('Fionna and Cake');
  await view.getByRole('button', { name: 'Make a new collection' }).click();
  await expect(view.getByRole('list', { name: 'In Adventure Time' }).getByRole('listitem')).toHaveCount(2);

  // Combine it back.
  await view.getByLabel('Combine with').selectOption({ label: 'Fionna and Cake (2)' });
  await view.getByRole('button', { name: 'Combine', exact: true }).click();
  await expect(view.getByRole('list', { name: 'In Adventure Time' }).getByRole('listitem')).toHaveCount(4);

  // Rename it, then ungroup: everything stands on its own again.
  await view.getByRole('button', { name: 'Rename' }).click();
  await view.getByLabel('Collection name').fill('Ooo');
  await view.getByRole('button', { name: 'Save' }).click();
  const renamed = page.getByRole('dialog', { name: 'Ooo' });
  await expect(renamed.getByRole('heading', { name: 'Ooo' })).toBeVisible();
  await renamed.getByRole('button', { name: 'Take apart' }).click();
  await expect(renamed).toBeHidden();
  await expect(page.getByRole('button', { name: /a collection of/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Distant Lands/ })).toBeVisible();
});

test('linked things can be grouped from an item page', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Dune', 'Book');
  await addItem(page, 'Dune Messiah', 'Book');
  await page.getByRole('link', { name: /Dune Messiah/ }).click();
  const conn = page.getByRole('region', { name: 'Connections' });
  await conn.getByRole('button', { name: 'Link to something' }).click();
  await conn.getByLabel('Item in your library').fill('dune');
  await conn.getByRole('button', { name: /^Dune Book/ }).click();
  await conn.getByRole('button', { name: 'Make a collection of these' }).click();
  await expect(conn).toContainText('Made the collection “Dune”');
  await page.goto('/#/shelf');
  await expect(page.getByRole('button', { name: /^Dune.*a collection of 2/ })).toBeVisible();
});

test('a collection with several genres stands on each genre shelf; one thing alone stands as itself', async ({ page }) => {
  await page.goto('/#/library');
  const things: [string, string][] = [['Delta One', 'Horror'], ['Delta Two', 'Fantasy'], ['Delta Three', 'Horror'], ['Echo One', 'Fantasy'], ['Echo Two', 'Fantasy']];
  for (const [title, genre] of things) {
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Add' });
    await sheet.getByLabel('Title').fill(title);
    await pickGenre(sheet, genre);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
  }
  await page.goto('/#/shelf');
  for (const name of ['Delta', 'Echo']) {
    await page.getByRole('button', { name: /Make a collection/ }).click();
    for (const [t] of things.filter(([t]) => t.startsWith(name))) await page.getByRole('link', { name: new RegExp(`^${t}`) }).click();
    const bar = page.getByRole('region', { name: 'Make a collection' });
    await bar.getByLabel('Name for the collection').fill(name);
    await bar.getByRole('button', { name: 'Make the collection' }).click();
    await expect(page.getByRole('button', { name: new RegExp(`^${name}`) }).first()).toBeVisible();
  }

  const shelf = (name: string) => page.getByRole('region', { name: new RegExp(`^${name}`) });
  const horror = shelf('Horror').getByRole('button', { name: /^Delta.*2 of the 3 in this collection: Delta One, Delta Three/ });
  const fantasy = shelf('Fantasy').getByRole('link', { name: /^Delta Two/ });
  await expect(horror).toBeVisible();
  await expect(fantasy).toBeVisible();
  await expect(shelf('Horror').locator('h2 .count')).toHaveText('2');
  await expect(shelf('Fantasy').locator('h2 .count')).toHaveText('3');

  // Opening the stack shows the whole collection.
  await horror.click();
  const view = page.getByRole('dialog', { name: 'Delta' });
  await expect(view.getByRole('list', { name: 'In Delta' }).getByRole('listitem')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();

  // Shelves by year: one stack again.
  await openShelfView(page);
  await page.getByLabel('Shelves by').selectOption('year');
  await expect(page.getByRole('button', { name: /^Delta.*a collection of 3/ })).toHaveCount(1);
  await page.getByLabel('Shelves by').selectOption('genre');
  await openShelfView(page);

  // Dragging the lone one onto another collection takes only it.
  const echo = shelf('Fantasy').getByRole('button', { name: /^Echo/ });
  await echo.scrollIntoViewIfNeeded();
  const a = (await fantasy.boundingBox())!;
  const b = (await echo.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 3);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 3, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('Added “Delta Two” to “Echo”.')).toBeVisible();
  await expect(shelf('Fantasy').getByRole('button', { name: /^Echo.*a collection of 3/ })).toBeVisible();
  await expect(shelf('Horror').getByRole('button', { name: /^Delta.*a collection of 2/ })).toBeVisible();
});
