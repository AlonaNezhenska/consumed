import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { addItem } from './helpers';

test('group things on the shelf, open the group, divide it, combine it and ungroup', async ({ page }) => {
  await page.goto('/#/library');
  for (const t of ['Adventure Time', 'Adventure Time: Distant Lands', 'Adventure Time: Fionna and Cake']) await addItem(page, t, 'Series');
  await page.goto('/#/shelf');

  // Choose three, group them; the name is suggested from what the titles share.
  await page.getByRole('button', { name: /Make a collection/ }).click();
  for (const t of ['Adventure Time', 'Adventure Time: Distant Lands', 'Adventure Time: Fionna and Cake']) {
    await page.getByRole('link', { name: new RegExp(`^${t}\\b(?!:)`) }).first().click();
  }
  const bar = page.getByRole('region', { name: 'Make a collection' });
  await expect(bar).toContainText('3 chosen');
  await expect(bar.getByLabel('Name for the collection')).toHaveAttribute('placeholder', 'Adventure Time');
  await bar.getByRole('button', { name: 'Make the collection' }).click();

  // One stack now, standing where the three were.
  const stack = page.getByRole('button', { name: /a collection of 3/ });
  await expect(stack).toBeVisible();
  await expect(page.getByRole('link', { name: /Distant Lands/ })).toHaveCount(0);
  // The shelf still counts the three series, not one stack.
  await expect(page.locator('h2 .count')).toHaveText(['3']);

  await stack.click();
  const view = page.getByRole('dialog', { name: 'Adventure Time' });
  await expect(view.getByRole('list', { name: 'In Adventure Time' }).getByRole('listitem')).toHaveCount(3);
  // Let the pieces finish flying out first: mid-flight they're faded.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
  const { violations } = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // Divide: Fionna and Cake becomes a collection of its own.
  await view.getByRole('button', { name: 'Edit collection' }).click();
  await view.getByRole('checkbox', { name: 'Select Adventure Time: Fionna and Cake' }).check();
  await view.getByLabel('Name for the new collection').fill('Fionna and Cake');
  await view.getByRole('button', { name: 'Make a new collection' }).click();
  await expect(view.getByRole('list', { name: 'In Adventure Time' }).getByRole('listitem')).toHaveCount(2);

  // Combine it back.
  await view.getByLabel('Combine with').selectOption({ label: 'Fionna and Cake (1)' });
  await view.getByRole('button', { name: 'Combine', exact: true }).click();
  await expect(view.getByRole('list', { name: 'In Adventure Time' }).getByRole('listitem')).toHaveCount(3);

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
