# Accounts and the online copy

Optional. Without an account, consumed works exactly as before and your library stays on your device. Signing in (with a password, or an emailed link) keeps a private online copy in [Supabase](https://supabase.com) and your devices in step.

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
5. Open **Settings → Account**, type your email, press **Email me a sign-in link**, and open the link on the same device and browser. Then choose a password there: other devices need only your email and that.

If **Not saved online** says the database isn't set up to let the app in, run `supabase/schema.sql` again. It's safe to repeat.

Each web address keeps its own library in the browser. On the computer that runs the app, use `http://localhost:5173`: an address like `192.168.…` changes with the Wi-Fi. Signing in at a new address brings the library there.

Never put the **service_role** key in the app: it bypasses every rule.

## How it works

- **Sign-in**: email and password, or an emailed one-time link (PKCE). The session is kept on the device and refreshed automatically. Signing out leaves the library on the device.
- **Sync**: when the app opens, a couple of seconds after each change, and when you come back online. The online copy is read like a sync file: every row is checked with the same allowlists before anything is saved, and for each item the newer change wins. Deletions travel too.
- **Covers** go to a private storage bucket (`covers/<your id>/<item id>`), sent only when they change.
- **Shelf decorations** travel in one extra row of `groups`; the ones changed last win.
- **Backups**: after the first sync of a day, a dated copy of everything goes to a private storage bucket (`backups/<your id>/<date>.json`). The last 14 and the first of each month (two years' worth) are kept. Covers aren't repeated in them.
- **Free plan**: Supabase pauses a free project that nobody uses for about a week. Nothing is deleted; open the project at supabase.com and press Restore.
- **Your data**: rows are tied to your account by row level security; nobody else, signed in or not, can read them. **Settings → Account → Delete the online copy** removes every row, cover and backup.
