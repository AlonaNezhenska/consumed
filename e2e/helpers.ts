import { expect, type Page } from '@playwright/test';

export async function addItem(page: Page, title: string, type = 'Book') {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill(title);
  // The radio itself is visually hidden behind its chip, so check it directly.
  await sheet.getByRole('radio', { name: type, exact: true }).check({ force: true });
  await sheet.getByRole('button', { name: 'Add to shelf' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
}

export const toast = (page: Page) => page.locator('.toast');
