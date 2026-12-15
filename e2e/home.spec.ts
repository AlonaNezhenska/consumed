import { pickGenre } from './helpers';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// The energy ball is drawn without a graphics card here, which is slow, above all at phone resolution.
test.describe.configure({ timeout: 120_000 });

async function noViolations(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`),
  ).toEqual([]);
}

async function addWithGenre(page: Page, title: string, type: string, genre: string) {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill(title);
  // Tap the visible chip, as a person would (the radio itself is visually hidden).
  const radio = sheet.getByRole('radio', { name: type, exact: true });
  await sheet.locator('label').filter({ has: page.getByRole('radio', { name: type, exact: true }) }).click();
  await expect(radio).toBeChecked();
  await pickGenre(sheet, genre);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
}

test('opening animation skips on tap, eclipse shows when empty, then energy & wall appear', async ({ page }) => {
  await page.goto('/');
  // Skip the opening animation with one tap.
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.isVisible()) await skip.click();

  // Empty home shows the eclipse invitation.
  await expect(page.getByRole('button', { name: 'Add your first item' })).toBeVisible();

  // Add first item and watch the eclipse become the living energy + wall.
  await page.getByRole('button', { name: 'Add your first item' }).click();
  await page.getByRole('combobox', { name: 'Title' }).fill('Dune');
  await pickGenre(page);
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('button', { name: 'Add your first item' })).toBeHidden();
  await expect(page.getByRole('link', { name: /Dune/ })).toBeVisible();

  // Plain list toggle works for keyboard / screen readers.
  await page.getByRole('button', { name: 'Plain list' }).click();
  await expect(page.getByRole('list', { name: 'Your consumed items' })).toBeVisible();

  // Library stays one tap away.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search your library' })).toBeVisible();
});

test('filter ball: 3 taps to only horror books and films, All content by genre, and Back works', async ({ page }) => {
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Skip' });
  if (await skip.isVisible()) await skip.click();

  await addWithGenre(page, 'Dracula', 'Book', 'Horror');
  await addWithGenre(page, 'Dune', 'Book', 'Science fiction');
  await addWithGenre(page, 'Alien', 'Movie', 'Horror');
  await addWithGenre(page, 'Midnight Mass', 'Series', 'Horror');

  // Switch to plain list so all matching links are straightforward to assert cleanly.
  await page.getByRole('button', { name: 'Plain list' }).click();

  // 3 taps: Literature -> Films -> Horror
  // The filter ball folds into a small ball in the corner; open it.
  await page.getByRole('button', { name: 'Filters' }).click();
  const bubbles = page.getByRole('group', { name: 'Content type bubbles' });
  await bubbles.getByRole('button', { name: 'Literature', exact: true }).click();
  await bubbles.getByRole('button', { name: 'Films', exact: true }).click();
  await page.getByRole('button', { name: 'Horror', exact: true }).click();

  await expect(page.getByRole('link', { name: /Dracula/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Alien/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Dune/ })).toBeHidden();
  await expect(page.getByRole('link', { name: /Midnight Mass/ })).toBeHidden();

  // Filters are saved in the address, so Back removes the Horror filter.
  await page.goBack();
  await expect(page.getByRole('link', { name: /Dune/ })).toBeVisible();

  // Special "All content" bubble filters by genre across every type.
  await bubbles.getByRole('button', { name: 'All content', exact: true }).click();
  await page.getByRole('button', { name: 'Horror', exact: true }).click();
  await expect(page.getByRole('link', { name: /Dracula/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Alien/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Midnight Mass/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Dune/ })).toBeHidden();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`new home has no axe violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    const skip = page.getByRole('button', { name: 'Skip' });
    if (await skip.isVisible()) await skip.click();
    await noViolations(page, `home-empty-${scheme}`);

    await addWithGenre(page, 'Dracula', 'Book', 'Horror');
    await addWithGenre(page, 'Alien', 'Movie', 'Horror');
    await noViolations(page, `home-wall-${scheme}`);

    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('group', { name: 'Content type bubbles' }).getByRole('button', { name: 'Literature', exact: true }).click();
    await noViolations(page, `home-filtered-${scheme}`);
  });
}
