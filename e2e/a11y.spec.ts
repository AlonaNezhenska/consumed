import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addItem } from './helpers';

async function noViolations(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.help}`)).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`no axe violations (${scheme})`, async ({ page }) => {
    // Seven full-page scans: slow when the whole suite runs at once.
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/#/library');
    await expect(page.getByRole('heading', { name: 'Your shelf is empty' })).toBeVisible();
    await noViolations(page, 'empty');

    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByText('More details').click();
    await noViolations(page, 'add sheet');
    await page.getByRole('button', { name: 'Cancel' }).click();

    await addItem(page, 'Dune');
    await addItem(page, 'Arrival', 'Movie');
    await noViolations(page, 'library');

    await page.getByRole('link', { name: /Dune/ }).click();
    await noViolations(page, 'detail');
    await page.getByRole('button', { name: 'Edit' }).click();
    await noViolations(page, 'edit');
    await page.getByRole('button', { name: 'Cancel' }).click();

    await page.goto('/#/year');
    await noViolations(page, 'year');
    await page.goto('/#/settings');
    await noViolations(page, 'settings');
  });
}
