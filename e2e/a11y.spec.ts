import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addItem } from './helpers';

async function noViolations(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.help} ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`)).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`no axe violations (${scheme})`, async ({ page }) => {
    // Seven full-page scans: slow when the whole suite runs at once.
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/#/library');
    await expect(page.getByRole('heading', { name: 'Your library is empty' })).toBeVisible();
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
    for (const p of ['settings', 'missing', 'shelf', 'pile', 'collections', 'universes']) {
      await page.goto(`/#/${p}`);
      await noViolations(page, p);
    }
    await page.goto('/#/shelf');
    await page.getByRole('button', { name: /View and filter/ }).click();
    await noViolations(page, 'shelf view');
  });
}
