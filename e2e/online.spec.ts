import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addItem } from './helpers';

const notice = (page: Page) => page.getByRole('complementary', { name: 'Saved online' });
const noViolations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).include('.online-notice').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id} ${v.help}`)).toEqual([]);
};
const DB = 'https://consumed-tests.supabase.co';

test('says when the library is only in this browser, and takes you to sign in', async ({ page }) => {
  await page.goto('/#/library');
  await expect(notice(page)).toContainText('Had books here before?');
  await addItem(page, 'Only Here');
  await expect(notice(page)).toContainText('Not saved online.');
  await noViolations(page);
  await page.screenshot({ path: `test-results/not-online-${test.info().project.name}.png` });
  await page.getByRole('button', { name: 'Sign in to save it' }).click();
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.goBack();
  await notice(page).getByRole('button', { name: 'Not now' }).click();
  await expect(notice(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('link', { name: /Only Here/ })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test('says when syncing fails, why, and stops once it works', async ({ page }) => {
  // Signed in to a made-up database that first refuses the tables, as one without permissions does.
  let refuse = true;
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'reader@example.com', created_at: '2026-12-01T00:00:00Z', app_metadata: {}, user_metadata: {} };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  await page.route(`${DB}/**`, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (r.request().url().includes('/auth/')) return r.fulfill({ status: 200, headers: cors, json: user });
    if (refuse) return r.fulfill({ status: 403, headers: cors, json: { code: '42501', message: 'permission denied for table items' } });
    return r.fulfill({ status: r.request().method() === 'GET' ? 200 : 201, headers: { ...cors, 'content-range': '0-0/1' }, json: [] });
  });
  await page.addInitScript((u) => {
    const part = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('sb-consumed-tests-auth-token', JSON.stringify({ access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: u.id, exp })}.c2ln`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: u }));
  }, user);
  await page.goto('/#/library');
  await expect(notice(page)).toContainText('the database isn’t set up to let the app in');
  await expect(notice(page)).toContainText('hasn’t been saved from here yet');
  await noViolations(page);
  refuse = false;
  await notice(page).getByRole('button', { name: 'Try again' }).click();
  await expect(notice(page)).toHaveCount(0);
});

test('sign in with a password, choose one, and go back to a daily backup', async ({ page }) => {
  // A small stand-in for the online side: accounts, rows and files, all in memory.
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'reader@example.com', created_at: '2026-12-01T00:00:00Z', app_metadata: {}, user_metadata: {} as Record<string, unknown> };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = () => ({ access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, exp })}.c2ln`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user });
  const rows: Record<string, Map<string, Record<string, unknown>>> = { items: new Map(), groups: new Map() };
  const files = new Map<string, Buffer>();
  await page.route(`${DB}/**`, async (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const json = (body: unknown, status = 200) => r.fulfill({ status, headers: { ...cors, 'content-range': '0-0/1' }, json: body });
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (url.pathname.endsWith('/token')) {
      const right = (req.postDataJSON() as { password?: string }).password === 'made-up-for-this-test';
      return right ? json(session()) : json({ code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
    }
    if (url.pathname.includes('/auth/')) {
      if (req.method() === 'PUT') user.user_metadata = (req.postDataJSON() as { data: Record<string, unknown> }).data;
      return json(user);
    }
    if (url.pathname.includes('/storage/')) {
      if (url.pathname.includes('/object/list/')) return json([...files.keys()].map((k) => ({ name: k.split('/').pop(), id: k })));
      const key = url.pathname.split('/backups/')[1] ?? '';
      if (req.method() === 'GET') return r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: files.get(key)! });
      const body = req.postDataBuffer()?.toString('utf8') ?? '';
      files.set(key, Buffer.from(body.slice(body.indexOf('{"app"'), body.lastIndexOf('}') + 1)));
      return json({ Key: key });
    }
    const table = rows[url.pathname.split('/').pop()!]!;
    if (req.method() === 'POST') for (const row of req.postDataJSON() as Record<string, unknown>[]) table.set(String(row.id), row);
    return req.method() === 'GET' ? json([...table.values()]) : json([], 201);
  });

  await page.goto('/#/library');
  await addItem(page, 'Kept Safe');
  await page.goto('/#/settings');
  await page.getByLabel('Email', { exact: true }).fill('reader@example.com');
  await page.getByLabel('Password', { exact: true }).fill('not-it');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('That email and password don’t match.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('made-up-for-this-test');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByTestId('account-card')).toContainText('reader@example.com');

  await page.getByLabel('Choose a password').fill('another-made-up-one');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Password saved.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change password' })).toBeVisible();

  // The first sync made today's backup. Then the book goes.
  await expect(page.getByLabel('Backup from')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include('.backups').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.goto('/#/library');
  await page.getByRole('link', { name: /Kept Safe/ }).click();
  await page.getByRole('button', { name: 'Delete' }).first().click();
  await expect(page.getByText('Your library is empty')).toBeVisible();
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Look inside' }).click();
  await expect(page.getByText('1 thing in it is missing from your library now.')).toBeVisible();
  await page.locator('.backups').screenshot({ path: `test-results/backups-${test.info().project.name}.png` });
  await page.getByRole('button', { name: 'Bring back' }).click();
  await expect(page.getByText('Brought back 1 thing.')).toBeVisible();
  await page.goto('/#/library');
  await expect(page.getByRole('link', { name: /Kept Safe/ })).toBeVisible();
});

test('offers to remove a double, and can undo it', async ({ page }) => {
  await page.goto('/#/library');
  await addItem(page, 'Twice Here');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Add' });
  await sheet.getByLabel('Title').fill('Twice Here');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  const box = page.getByRole('complementary', { name: 'Doubles' });
  await expect(box).toContainText('One thing is in your library twice.');
  await box.getByRole('button', { name: 'Remove 1' }).click();
  await expect(box).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Twice Here/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('link', { name: /Twice Here/ })).toHaveCount(2);
});

test('inside the phone app, sign-in is by password: an emailed link would open in the browser instead', async ({ page }) => {
  await page.addInitScript(() => { (window as { consumedReturnUrl?: string }).consumedReturnUrl = 'exp://example/--/auth'; });
  await page.goto('/#/settings');
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByText('On your computer, open consumed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email me a sign-in link' })).toHaveCount(0);
});

test('a new device shows a big library at once, and fetches the covers after, also when closed halfway', async ({ page }) => {
  test.setTimeout(150_000);
  const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'reader@example.com', created_at: '2026-12-01T00:00:00Z', app_metadata: {}, user_metadata: { has_password: true } };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = { access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, exp })}.c2ln`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
  const N = 400;
  const items = Array.from({ length: N }, (_, i) => {
    const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    return { id, updated_at: 1000, cover_rev: 'abc', data: { id, type: 'book', title: `Faraway ${i}`, genre: 'Fantasy', tags: [], status: 'finished', dateFinished: '2026-01-01', createdAt: 1000, updatedAt: 1000 } };
  });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const fetched: string[] = [];
  let sentUp = 0;
  await page.route(`${DB}/**`, async (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const json = (body: unknown, status = 200) => r.fulfill({ status, headers: { ...cors, 'content-range': `0-0/${N}` }, json: body });
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (url.pathname.endsWith('/token')) return json(session);
    if (url.pathname.includes('/auth/')) return json(user);
    if (url.pathname.includes('/covers/')) {
      if (req.method() !== 'GET') { sentUp++; return json({}); }
      await new Promise((d) => setTimeout(d, 150));
      fetched.push(url.pathname);
      return r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'image/png' }, body: png }).catch(() => {});
    }
    if (url.pathname.includes('/storage/')) return json(req.url().includes('/list/') ? [] : { Key: 'x' });
    if (req.method() === 'POST' && url.pathname.endsWith('/items')) sentUp++;
    return req.method() === 'GET' ? json(url.pathname.endsWith('/items') ? items : []) : json([], 201);
  });
  const withCovers = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((r) => { const q = indexedDB.open('consumed'); q.onsuccess = () => r(q.result); });
    const all = await new Promise<{ cover?: Blob }[]>((r) => { const q = db.transaction('items').objectStore('items').getAll(); q.onsuccess = () => r(q.result); });
    db.close();
    return [all.length, all.filter((i) => i.cover).length];
  });

  await page.goto('/#/settings');
  await page.getByLabel('Email', { exact: true }).fill('reader@example.com');
  await page.getByLabel('Password', { exact: true }).fill('made-up-for-this-test');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByTestId('account-card')).toBeVisible();
  await page.goto('/#/library');
  await expect(page.getByRole('link', { name: /Faraway/ }).first()).toBeVisible({ timeout: 5000 });
  const [all, some] = await withCovers();
  expect(all).toBe(N);
  expect(some).toBeLessThan(N);

  // Closed before it's done: the rest comes next time, not everything again.
  await expect.poll(async () => (await withCovers())[1], { timeout: 15_000 }).toBeGreaterThan(60);
  await page.reload();
  await expect.poll(async () => (await withCovers())[1], { timeout: 100_000, intervals: [2000] }).toBe(N);
  expect(fetched.length).toBeLessThan(N * 1.5);
  expect(sentUp).toBe(0);
});
