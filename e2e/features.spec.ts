import { expect, test } from '@playwright/test';
import { addItem, openShelfView, pickGenre } from './helpers';

test('revisiting and moods: picked in the form, shown on the item, filtered on the shelf', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill('Howl’s Moving Castle');
  await sheet.getByRole('radio', { name: 'Movie', exact: true }).dispatchEvent('click');
  await sheet.getByText('More details').click();
  await sheet.getByRole('radio', { name: 'Revisiting' }).dispatchEvent('click');
  await sheet.getByRole('checkbox', { name: 'cozy' }).dispatchEvent('click');
  await sheet.getByRole('checkbox', { name: 'heartwarming' }).dispatchEvent('click');
  await pickGenre(sheet);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await addItem(page, 'Alien', 'Movie');

  await page.getByRole('link', { name: /Howl/ }).first().click();
  await expect(page.getByText('Revisiting').first()).toBeVisible();
  await expect(page.locator('.tag.mood', { hasText: 'cozy' })).toBeVisible();

  await page.goto('/#/shelf');
  await expect(page.getByRole('link', { name: /Howl/ })).toBeVisible();
  await openShelfView(page);
  await page.getByRole('button', { name: 'cozy' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'shown' })).toContainText('1 of 2 shown');
  await expect(page.getByRole('link', { name: /^Alien/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('combobox', { name: 'Sort' }).selectOption({ label: 'Title A–Z' });
  const titles = await page.locator('.shelf a.book, .shelf .book').allInnerTexts();
  expect(titles.join(' ').indexOf('Alien')).toBeLessThan(titles.join(' ').indexOf('Howl'));
});

test('the shelf can be searched', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Spirited Away', 'Movie');
  await addItem(page, 'Dune');
  await page.goto('/#/shelf');
  const search = page.getByRole('searchbox', { name: 'Search your shelf' });
  await search.fill('spirit');
  await expect(page.getByRole('status').filter({ hasText: 'match' })).toContainText('1 match for “spirit”');
  await expect(page.getByRole('link', { name: /Spirited Away/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Dune/ })).toHaveCount(0);
  await search.fill('nothing like this');
  await expect(page.getByText('Nothing on your shelf matches')).toBeVisible();
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await expect(page.getByRole('link', { name: /^Dune/ })).toBeVisible();
});

test('right-click to select several and make a collection; drag one onto another; search inside a collection', async ({ page }, info) => {
  await page.goto('/#/library');
  for (const t of ['Arrival', 'Contact', 'Solaris', 'Stalker']) await addItem(page, t, 'Movie');
  await page.goto('/#/shelf');
  const book = (t: string) => page.locator('[data-item]').filter({ hasText: t }).locator('.book');

  if (info.project.name === 'desktop') {
    await book('Arrival').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Select several…' }).click();
    await book('Contact').click({ button: 'right' });
    await page.getByRole('menuitem', { name: /Make a collection \(2\)/ }).click();
    await expect(page.getByRole('button', { name: /a collection of 2/ })).toBeVisible();

    // Drag Solaris onto Stalker: a new collection of the two.
    const from = (await book('Solaris').boundingBox())!;
    const to = (await book('Stalker').boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2, { steps: 4 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByRole('button', { name: /a collection of 2/ })).toHaveCount(2);
  } else {
    // Phones get there through Make a collection.
    await page.getByRole('button', { name: /Make a collection/ }).click();
    await book('Arrival').click();
    await book('Contact').click();
    await page.getByRole('button', { name: 'Make the collection' }).click();
    await expect(page.getByRole('button', { name: /a collection of 2/ })).toBeVisible();
  }

  // Inside an open collection: search what's in it (shown from four things up).
  if (info.project.name === 'desktop') {
    const stacks = page.getByRole('button', { name: /a collection of 2/ });
    await stacks.nth(0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Select several…' }).click();
    await stacks.nth(1).click();
    await page.getByRole('button', { name: 'Put together in one collection' }).click();
    await page.getByRole('button', { name: /a collection of 4/ }).click();
    const search = page.getByRole('searchbox', { name: /^Search in / });
    await search.fill('sol');
    await expect(page.getByText('1 of 4 match “sol”')).toBeVisible();
    await expect(page.getByRole('list', { name: /^In / }).getByRole('listitem')).toHaveCount(1);
  }
});

test('a series can be followed episode by episode', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill('Avatar: The Last Airbender');
  await sheet.getByRole('radio', { name: 'Series', exact: true }).dispatchEvent('click');
  await sheet.getByRole('radio', { name: 'Want to try' }).dispatchEvent('click');
  await pickGenre(sheet);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('link', { name: /Avatar/ }).first().click();

  const eps = page.getByRole('region', { name: 'Seasons and episodes' });
  await eps.getByRole('button', { name: 'Add a season' }).click();
  await eps.getByLabel('Episodes').fill('3');
  await eps.getByLabel(/Name/).fill('Book One: Water');
  await eps.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(eps.getByRole('list', { name: 'Book One: Water episodes' }).getByRole('button')).toHaveCount(3);

  await eps.getByRole('button', { name: 'Episode 2' }).click();
  await eps.getByRole('button', { name: /Mark everything before S1 E2/ }).click();
  await expect(eps).toContainText('2 of 3 episodes seen');
  await expect(eps.getByRole('button', { name: 'Episode 2' })).toHaveAttribute('aria-pressed', 'true');
  // Starting it moved it out of Want to try.
  await expect(page.getByText('In progress').first()).toBeVisible();
  await eps.getByRole('button', { name: 'Seen S1 E3' }).click();
  await eps.getByRole('button', { name: /Mark as finished/ }).click();
  await expect(eps).toContainText('Marked as finished');
});

test('collections and universes pages', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Spirited Away', 'Movie');
  await addItem(page, 'Dune', 'Book');
  await addItem(page, 'Dune Messiah', 'Book');

  await page.goto('/#/collections');
  await page.getByRole('button', { name: /New collection/ }).click();
  const form = page.getByRole('form', { name: 'New collection' });
  await form.getByLabel('Name').fill('Ghibli nights');
  await form.getByRole('checkbox', { name: /Spirited Away/ }).check();
  await form.getByRole('button', { name: /Make it/ }).click();
  await expect(page.getByRole('list', { name: 'Your collections' })).toContainText('Ghibli nights');
  await page.getByRole('button', { name: /Ghibli nights/ }).click();
  await expect(page.getByRole('dialog', { name: 'Ghibli nights' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Ghibli nights' }).getByRole('button', { name: 'Close' }).click();

  await page.goto('/#/universes');
  await expect(page.getByText('No universes yet')).toBeVisible();
  await page.goto('/#/library');
  await page.getByRole('link', { name: /Dune Messiah/ }).click();
  const conn = page.getByRole('region', { name: 'Connections' });
  await conn.getByRole('button', { name: 'Link to something' }).click();
  await conn.getByLabel('This one').selectOption({ label: 'follows' });
  await conn.getByLabel('Item in your library').fill('dune');
  await conn.getByRole('button', { name: /^Dune Book/ }).click();
  await expect(conn.getByRole('button', { name: 'Make a collection of these' })).toBeVisible();
  await page.goto('/#/universes');
  const list = page.getByRole('list', { name: 'Your universes' });
  await expect(list.getByRole('heading', { name: 'Dune' })).toBeVisible();
  await expect(list).toContainText('2 of 2 finished');
  await list.getByRole('button', { name: 'Make a collection' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Made the collection' })).toBeVisible();

  // Edit: add Spirited Away, rename, then take it out again.
  await list.getByRole('button', { name: 'Edit' }).click();
  await list.getByLabel('Universe name').fill('Arrakis');
  await list.getByLabel(/^Add to/).fill('spirited');
  await list.getByRole('button', { name: /Spirited Away/ }).click();
  await expect(list).toContainText('3 things');
  await expect(list.getByLabel('Universe name')).toHaveValue('Arrakis');
  await list.getByRole('button', { name: 'Take Spirited Away out of Arrakis' }).click();
  await expect(list).toContainText('2 things');
  await list.getByRole('button', { name: 'Done' }).click();
  await expect(list.getByRole('heading', { name: 'Arrakis' })).toBeVisible();

  // A new one from two things.
  await page.goto('/#/library');
  await addItem(page, 'Howl', 'Movie');
  await page.goto('/#/universes');
  await page.getByRole('button', { name: /New universe/ }).click();
  const maker = page.getByRole('form', { name: 'New universe' });
  await maker.getByLabel(/^Name/).fill('Ghibli');
  await maker.getByLabel('Add something from your library').fill('spirited');
  await maker.getByRole('button', { name: /Spirited Away/ }).click();
  await maker.getByLabel('Add something from your library').fill('howl');
  await maker.getByRole('button', { name: /Howl/ }).click();
  await maker.getByRole('button', { name: 'Make universe' }).click();
  await expect(page.getByRole('list', { name: 'Your universes' }).getByRole('heading', { name: 'Ghibli' })).toBeVisible();
});

test('settings show which sources wait for a key', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('checkbox', { name: 'Search for things to add' }).check();
  const src = page.getByRole('region', { name: 'Sources' });
  await expect(src).toContainText('Open Library');
  await expect(src).toContainText(/TMDB\s*Waiting for a key|TMDB On/);
});

test('want to try waits in the pile, off the shelf and home, and moves on in one tap', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Dune', 'Book');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill('Piranesi');
  await sheet.getByRole('radio', { name: 'Want to try' }).dispatchEvent('click');
  await pickGenre(sheet);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();

  // Not on the home wall or the shelf…
  await page.goto('/#/');
  await expect(page.getByRole('link', { name: /Dune/ }).first()).toBeAttached();
  await expect(page.getByRole('link', { name: /Piranesi/ })).toHaveCount(0);
  await page.goto('/#/shelf');
  await expect(page.getByRole('link', { name: /Piranesi/ })).toHaveCount(0);

  // …but in the pile, where one tap starts it.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click();
  await page.getByRole('navigation', { name: 'Library' }).getByRole('link', { name: /Pile/ }).click();
  await expect(page.getByRole('heading', { name: /Book/ })).toBeVisible();
  await page.getByRole('button', { name: 'Start: Piranesi' }).click();
  await expect(page.getByText('Your pile is empty')).toBeVisible();

  // On its page, finishing and rating are one tap each.
  await page.goto('/#/library');
  await page.getByRole('link', { name: 'Piranesi', exact: true }).click();
  const status = page.getByRole('radiogroup', { name: 'Status' });
  await expect(status.getByRole('radio', { name: 'In progress' })).toHaveAttribute('aria-checked', 'true');
  await status.getByRole('radio', { name: 'Finished' }).click();
  await expect(status.getByRole('radio', { name: 'Finished' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('group', { name: 'Rate it' }).getByRole('button', { name: '4 of 5' }).click();
  await expect(page.getByText('4 of 5 stars')).toBeAttached();
});

test('a picked cover opens the cropper with a preview of the item page', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill('Desperate Housewives');
  // A 40 x 20 red picture, wider than a cover, so cropping matters.
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 20;
    c.getContext('2d')!.fillStyle = '#c00';
    c.getContext('2d')!.fillRect(0, 0, 40, 20);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await sheet.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'dh.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const crop = page.getByRole('dialog', { name: 'Crop the cover' });
  await expect(crop.getByRole('img', { name: 'Preview on the item page' })).toContainText('Desperate Housewives');
  await crop.getByRole('button', { name: 'Save' }).click();
  await expect(crop).toBeHidden();
  await expect(sheet.getByRole('button', { name: 'Crop cover' })).toBeVisible();
  await expect(sheet.getByRole('status').filter({ hasText: 'Cover cropped' })).toBeVisible();
});

test('on a phone, pressing and holding something on the shelf opens its menu', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'Touch only');
  await page.goto('/#/library');
  await addItem(page, 'Dune');
  await page.goto('/#/shelf');
  const book = page.getByRole('link', { name: /^Dune/ });
  await book.scrollIntoViewIfNeeded();
  const b = (await book.boundingBox())!;
  const at = { x: b.x + b.width / 2, y: b.y + b.height / 3 };
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await page.waitForTimeout(450);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('menuitem', { name: 'Select several…' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Open', exact: true }).click();
  await expect(page).toHaveURL(/#\/item\//);
});
