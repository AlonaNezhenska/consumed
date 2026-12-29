# Security

Accounts are optional, and your library never leaves your device unless you sign in, sync or export it. With an account, the online copy lives in Supabase behind row level security (each row and cover belongs to one user; see `supabase/schema.sql` and [ACCOUNTS.md](ACCOUNTS.md)); the app only ever holds the public anon key, sign-in is by password (kept by Supabase, never by the app) or emailed one-time link (PKCE), and everything downloaded is validated like an imported file. The only server-side code is an optional search service (`/api`) that holds API keys for media databases; the app works without it. What's left, and how it's handled:

## What we protect against

| Risk | How |
|---|---|
| Script injection from stored or imported text | All text is rendered as text (Svelte `{value}`), never as HTML. `src/lib/safety.test.ts` fails the build if `{@html}`, `innerHTML`, `eval` or similar appear in the source |
| A malicious import file | Treated as untrusted ([src/lib/portability.ts](../src/lib/portability.ts)): 100 MB limit, strict JSON or CSV shape, unknown fields reject the item, every item re-validated, nothing saved until you confirm the preview, and nothing you already have is replaced unless you tick it. Error messages never echo the file. Tested with a hostile file in `portability.test.ts` |
| Spreadsheet formula injection from CSV export | Cells starting with `= + - @`, tab or carriage return get a leading `'` |
| Third-party scripts and tracking | None. No CDN, no analytics, no web fonts. Scripts, styles and images only from our own origin |
| Search (off by default) | Only the typed text is sent, without cookies or referrer. Every source's response is parsed field by field with length limits into one shape ([src/lib/search](../src/lib/search)); dates, ids and links are checked against strict patterns. Covers only from allowlisted HTTPS hosts (including after redirects), only JPEG/PNG/WebP up to 2 MB, stored locally |
| The search service itself | Every input is checked and never echoed back. Only allowlisted sources are called, each with its own per-minute limit, plus 90 requests a minute per client. Answers are cached briefly and capped at 3 MB. The image route only fetches from known cover hosts. Tested in `search.test.ts` |
| Adding from a link (fan fiction, courses, pages) | Server side only. Only `https`, no user names or passwords in the link, no private or local addresses (checked again after DNS and after every redirect), at most 3 redirects, 2 MB, 8 seconds. Only the title, author, summary and a few counts are read from the page, as text |
| Search details kept with items | `meta` and `links` are validated like every other field (known sources, id and date patterns, `https` links only, length limits); anything unexpected is dropped, in the app, imports and sync |
| Gemma built in (`/api/ai`) | The key stays on the server. Only this app's own three questions are passed on, from its own origin, 12 a minute per visitor. A photo (JPEG, PNG or WebP, base64, about 2 MB at most) goes only with the question that reads a notebook page, and that question only with one. The answer is parsed into plain text pieces and shown for checking before anything is saved. Tested in `aiRoute.test.ts` |
| Data loss | Soft delete with 30 days to restore, export/import, a monthly backup reminder, and a request for persistent storage |
| Vulnerable dependencies | One runtime dependency (Dexie). Versions are pinned; Dependabot checks weekly |

## Content Security Policy

The production build adds a CSP `<meta>` tag (see `vite.config.ts`):

```
default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self';
connect-src 'self' https://openlibrary.org https://covers.openlibrary.org https://archive.org https://*.archive.org https://www.wikidata.org
  https://itunes.apple.com https://*.mzstatic.com https://api.crossref.org https://api.openalex.org
  https://graphql.anilist.co https://generativelanguage.googleapis.com http://localhost:11434;
object-src 'none'; base-uri 'none'; form-action 'none'
```

The outside `connect-src` hosts are only used when search is on, and only when the app is hosted without its search service: then the browser searches the sources that need no key directly. With the service, the browser only talks to its own origin. (The last two are for the optional AI features.) Covers are downloaded with `fetch`, checked, and stored on the device, then shown from `blob:` URLs, so `img-src` never needs an outside host.

No inline scripts, no `eval`, no outside connections. The dev server doesn't get it, because Vite injects inline code during development.

## Hosting

Serve it **over HTTPS only**, with these headers. `public/_headers` sets them on Netlify and Cloudflare Pages; on other hosts, add them in the host's config:

- `Content-Security-Policy`: the policy above plus `frame-ancestors 'none'` (stops the app being framed; only works as a header, not in `<meta>`)
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `Permissions-Policy` turning off camera, microphone, location and payment
- Redirect all `http://` requests to `https://`

GitHub Pages can't set headers, but it does enforce HTTPS ("Enforce HTTPS" in the Pages settings) and the CSP `<meta>` tag still applies.

## Secrets

The app itself has none, and must never have any: everything under `src/` ships to the browser.

The search service reads its API keys (TMDB, IGDB, Google Books, Listen Notes, OpenAlex) from environment variables on the server: `.env` locally (git-ignored; see `.env.example`), or the host's settings (Cloudflare Pages → Settings → Environment variables). They're never sent to the browser, never logged, and never part of a response. Sources without a key are simply skipped, and search falls back to the free ones.

## Reporting a problem

Open a GitHub issue, or for anything sensitive, use GitHub's private vulnerability reporting on this repository.
