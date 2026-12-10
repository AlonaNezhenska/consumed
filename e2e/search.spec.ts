import { pickGenre } from './helpers';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

/** The search service is mocked: these tests never reach the real sources. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('consumed:lookup', 'on'));
  const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/search?**', (route) => route.fulfill(json({
    results: [
      { key: 'tmdb:tv/15260', provider: 'tmdb', providerId: 'tv/15260', category: 'series', title: 'Adventure Time', creator: 'Pendleton Ward', released: '2010-04-05', description: 'Finn and Jake go on adventures.', identifiers: { wikidata: 'Q53093' } },
      { key: 'openlibrary:OL1W', provider: 'openlibrary', providerId: 'OL1W', category: 'book', title: 'Adventure Time: The Enchiridion', creator: 'Someone' },
      { key: 'igdb:1', provider: 'igdb', providerId: '1', category: 'game', title: 'Adventure Time: Pirates of the Enchiridion', released: '2018' },
    ],
    unavailable: [],
    sources: [{ id: 'tmdb', name: 'TMDB', attribution: '' }, { id: 'openlibrary', name: 'Open Library', attribution: '' }],
  })));
  await page.route('**/api/details?**', (route) => route.fulfill(json({ result: {
    key: 'tmdb:tv/15260', provider: 'tmdb', providerId: 'tv/15260', category: 'series', title: 'Adventure Time', creator: 'Pendleton Ward', episodes: 283,
    relations: [
      { kind: 'has_part', title: 'Adventure Time: Season 1', category: 'series', provider: 'tmdb', providerId: 'tv/15260/season/1' },
      { kind: 'spinoff', title: 'Adventure Time: Fionna and Cake', category: 'series', provider: 'wikidata', providerId: 'Q108365889' },
    ],
  } })));
  await page.route('**/api/image?**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('/#/library');
});

test('search, preview, link a related title, and catch a duplicate', async ({ page }) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  const search = sheet.getByRole('searchbox', { name: 'Search for something to add' });
  await expect(search).toBeFocused();
  await search.fill('adventure time');
  const results = sheet.getByRole('list', { name: 'Results' });
  await expect(results.getByRole('button')).toHaveCount(3);
  await expect(sheet.getByText('Results from TMDB, Open Library.')).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await results.getByRole('button', { name: /Adventure Time Pendleton Ward/ }).click();
  await expect(sheet.getByLabel('Title')).toHaveValue('Adventure Time');
  await expect(sheet.getByText('Finn and Jake go on adventures.')).toBeVisible();
  await sheet.getByRole('checkbox', { name: /Adventure Time: Season 1/ }).check();
  // Not in the library yet: added as Want unless you say you've finished it.
  const as = sheet.getByRole('radiogroup', { name: 'Add Adventure Time: Season 1 as' });
  await expect(as.getByRole('radio', { name: 'Want' })).toHaveAttribute('aria-checked', 'true');
  await as.getByRole('radio', { name: 'Finished' }).click();
  await sheet.getByRole('button', { name: 'Not related: Adventure Time: Fionna and Cake' }).click();
  await pickGenre(sheet);
  await sheet.getByRole('button', { name: 'Add to shelf' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('link', { name: /^Adventure Time: Season 1/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Adventure Time: Season 1/ })).not.toContainText('Want to try');

  // The link shows on the show's page, and can be removed.
  await page.getByRole('link', { name: /^Adventure Time(?!:)/ }).first().click();
  const conn = page.getByRole('region', { name: 'Connections' });
  await expect(conn.getByRole('link', { name: 'Adventure Time: Season 1' })).toBeVisible();
  await expect(conn).toContainText('Includes');
  await conn.getByRole('button', { name: 'Remove link to Adventure Time: Season 1' }).click();
  await expect(conn.getByRole('link', { name: 'Adventure Time: Season 1' })).toBeHidden();
  await page.goto('/#/library');

  // The same show again is caught, and only added when you say so.
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await sheet.getByRole('searchbox').fill('adventure time');
  await sheet.getByRole('list', { name: 'Results' }).getByRole('button', { name: /Adventure Time Pendleton Ward/ }).click();
  await expect(sheet.getByText('You already have')).toBeVisible();
  await pickGenre(sheet);
  await sheet.getByRole('button', { name: 'Add to shelf' }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Cancel' }).click();
});

test('add it yourself keeps what you typed', async ({ page }) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByRole('searchbox').fill('My cousin’s zine');
  await sheet.getByRole('button', { name: 'Add it yourself' }).click();
  await expect(sheet.getByLabel('Title')).toHaveValue('My cousin’s zine');
  await expect(sheet.getByLabel('Title')).toBeFocused();
});
