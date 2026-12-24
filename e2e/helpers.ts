import { expect, test, type Locator, type Page } from '@playwright/test';

/** Picks a genre (or subgenre) in the form, unless one is already chosen. */
export async function pickGenre(scope: Page | Locator, name = 'Fantasy') {
  const details = scope.locator('details').filter({ hasText: 'More details' });
  if ((await details.count()) && !(await details.evaluate((d) => (d as HTMLDetailsElement).open))) await details.locator('summary').click();
  const genre = scope.getByRole('group', { name: /^Genre/ });
  if (await genre.getByRole('button', { name: /^Remove genre/ }).count()) return;
  await genre.getByRole('searchbox').fill(name);
  await genre.getByRole('searchbox').press('Enter');
  await expect(genre.getByRole('button', { name: `Remove genre ${name}` })).toBeVisible();
}

/** Opens a page from the menu in the corner. */
export async function fromMenu(page: Page, name: string | RegExp) {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name }).or(page.getByRole('menuitem', { name })).first().click();
}

/** Opens the shelf's View and filter. */
export const openShelfView = (page: Page) => page.getByRole('button', { name: /View and filter/ }).click();

export async function addItem(page: Page, title: string, type = 'Book') {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill(title);
  // The radio itself is visually hidden behind its chip, so check it directly.
  await sheet.getByRole('radio', { name: type, exact: true }).dispatchEvent('click');
  await pickGenre(sheet);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
}

/** The notebook is at this page: on its own on a phone, side by side with its neighbour on a wide screen. */
export async function atPage(page: Page, n: number, of: number) {
  const left = n - ((n - 1) % 2);
  const pair = test.info().project.name === 'desktop' && left < of;
  await expect(page.locator('.where')).toHaveText(`${pair ? `${left}–${left + 1}` : n} of ${of}`);
}

/** Turns back a page, unless the first one is already on screen. */
export async function turnBack(page: Page) {
  const back = page.getByRole('button', { name: /Previous/ });
  if (await back.isEnabled()) await back.click();
}

export const toast = (page: Page) => page.locator('.toast');
