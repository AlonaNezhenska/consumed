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
  await addItem(page, 'Porco Rosso', 'Movie');
  await addItem(page, 'Dune', 'Book');
  await addItem(page, 'Dune Messiah', 'Book');

  await page.goto('/#/collections');
  await page.getByRole('button', { name: /New collection/ }).click();
  const form = page.getByRole('form', { name: 'New collection' });
  await form.getByLabel('Name').fill('Ghibli nights');
  await form.getByRole('checkbox', { name: /Spirited Away/ }).check();
  // One thing alone isn't a collection.
  await form.getByRole('button', { name: /Make it/ }).click();
  await expect(page.getByText('Pick at least two things for it.')).toBeVisible();
  await form.getByRole('checkbox', { name: /Porco Rosso/ }).check();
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

test('an audiobook with a big cover stays in its place on the cards for what you’re reading', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Loud Book');
  await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 600 });
    canvas.getContext('2d')!.fillRect(0, 0, 900, 600);
    const cover = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    const db = await new Promise<IDBDatabase>((r) => { const q = indexedDB.open('consumed'); q.onsuccess = () => r(q.result); });
    await new Promise<void>((done) => {
      const tx = db.transaction('items', 'readwrite');
      const all = tx.objectStore('items').getAll();
      all.onsuccess = () => { for (const i of all.result) tx.objectStore('items').put({ ...i, status: 'in_progress', audiobook: true, creator: 'Somebody', cover }); };
      tx.oncomplete = () => done();
    });
    db.close();
  });
  await page.reload();
  const card = page.locator('.now .card');
  await expect(card.locator('.c-art')).toBeVisible();
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.c-art')].every((i) => i.complete && i.naturalWidth));
  const art = (await card.locator('.obj').boundingBox())!;
  for (const other of ['.card-text', '.add-note']) expect(art.x + art.width).toBeLessThanOrEqual((await card.locator(other).boundingBox())!.x);
  const inRow = (await page.locator('a[data-item] .obj').first().boundingBox())!;
  expect(inRow.width).toBeLessThan(45);
  await card.screenshot({ path: `test-results/card-${test.info().project.name}.png` });
});

test('Ctrl and the wheel (or a touchpad pinch) zooms the shelf and the notebook, and it is remembered', async ({ page }) => {
  await page.goto('/#/library');
  for (const t of ['Near One', 'Near Two', 'Near Three']) await addItem(page, t);
  const wheel = async (el: ReturnType<typeof page.locator>, by: number, times = 5) => {
    await el.scrollIntoViewIfNeeded();
    const b = (await el.boundingBox())!;
    const at = { x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 80) };
    await page.mouse.move(at.x, at.y);
    await page.keyboard.down('Control');
    for (let i = 0; i < times; i++) { await page.mouse.wheel(0, by); await page.waitForTimeout(60); }
    await page.keyboard.up('Control');
    return at;
  };
  const width = async (l: ReturnType<typeof page.locator>) => (await l.boundingBox())!.width;
  const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  await page.goto('/#/shelf');
  const book = page.locator('li[data-item] .book').first();
  const before = await width(book);
  await wheel(page.locator('li[data-item]').first(), -100);
  expect(await width(book)).toBeGreaterThan(before * 1.3);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/zoom-shelf-${test.info().project.name}.png` });
  await page.reload();
  expect(await width(book)).toBeGreaterThan(before * 1.3);
  const shelfZoom = page.getByRole('group', { name: 'Zoom the shelf' });
  await shelfZoom.getByRole('button', { name: /Back to 100%/ }).click();
  await expect.poll(() => width(book)).toBeCloseTo(before, 0);

  await page.goto('/#/library');
  await page.getByRole('link', { name: /Near One/ }).click();
  await page.getByRole('main').getByRole('button', { name: /notebook/i }).or(page.getByRole('main').getByRole('link', { name: /notebook/i })).first().click();
  const pages = page.locator('.book');
  await expect(pages).toBeVisible();
  await page.waitForFunction(() => !document.querySelector('.cover'));
  const small = await width(pages);
  const spot = async (at: { x: number; y: number }) => { const b = (await pages.boundingBox())!; return [(at.x - b.x) / b.width, (at.y - b.y) / b.height] as const; };
  await pages.scrollIntoViewIfNeeded();
  const b = (await pages.boundingBox())!;
  const was = await spot({ x: b.x + b.width / 2, y: b.y + 80 });
  const at = await wheel(pages, -100);
  expect(await width(pages)).toBeGreaterThan(small * 1.8);
  const is = await spot(at);
  expect(Math.abs(is[0] - was[0])).toBeLessThan(0.03);
  expect(Math.abs(is[1] - was[1])).toBeLessThan(0.05);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `test-results/zoom-notebook-${test.info().project.name}.png` });
  await wheel(pages, 100, 12);
  expect(await width(pages)).toBeLessThan(small);
});
