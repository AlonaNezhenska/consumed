# Accounts and the online copy

Optional. Without an account, consumed works exactly as before and your library stays on your device. Signing in (with an emailed link, no password) keeps a private online copy in [Supabase](https://supabase.com) and your devices in step.

## Setting it up (once)

1. Create a free project at https://supabase.com (pick a region near you; any database password, you won't need it here).
2. **SQL Editor → New query**: paste all of `supabase/schema.sql` and press **Run**. It creates the `items` and `groups` tables, a private `covers` bucket, and the rules that let each person reach only their own rows.
3. **Authentication → URL Configuration**: set **Site URL** to where the app runs (for example `http://localhost:5173` while trying it, or your Cloudflare Pages address), and add the same under **Redirect URLs**. The sign-in link only returns to these.
4. **Project Settings → API**: copy the **Project URL** and the **anon public** key into `.env`:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
   On Cloudflare Pages, add both under Settings → Environment variables and deploy again. Restart `npm run dev` after changing `.env`.
5. Open **Settings → Account**, type your email, and open the link it sends on the same device and browser.

Never put the **service_role** key in the app: it bypasses every rule.

## How it works

- **Sign-in**: an emailed one-time link (PKCE). The session is kept on the device and refreshed automatically. Signing out leaves the library on the device.
- **Sync**: when the app opens, a couple of seconds after each change, and when you come back online. The online copy is read like a sync file: every row is checked with the same allowlists before anything is saved, and for each item the newer change wins. Deletions travel too.
- **Covers** go to a private storage bucket (`covers/<your id>/<item id>`), sent only when they change.
- **Your data**: rows are tied to your account by row level security; nobody else, signed in or not, can read them. **Settings → Account → Delete the online copy** removes every row and cover.
