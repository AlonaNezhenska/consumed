# Security

consumed has no server and no accounts, so most web-app risks don't apply. What's left, and how it's handled:

## What we protect against

| Risk | How |
|---|---|
| Script injection from stored or imported text | All text is rendered as text (Svelte `{value}`), never as HTML. `src/lib/safety.test.ts` fails the build if `{@html}`, `innerHTML`, `eval` or similar appear in the source |
| A malicious import file | Treated as untrusted ([src/lib/portability.ts](../src/lib/portability.ts)): 5 MB limit, strict JSON shape, unknown fields reject the item, every item re-validated, nothing saved until you confirm the preview. Error messages never echo the file. Tested with a hostile file in `portability.test.ts` |
| Spreadsheet formula injection from CSV export | Cells starting with `= + - @`, tab or carriage return get a leading `'` |
| Third-party scripts and tracking | None. No CDN, no analytics, no web fonts. Scripts, styles and images only from our own origin |
| Lookup responses (M5, off by default) | Only the typed title is sent, without cookies or referrer. Responses are parsed field by field with length limits; covers only from allowlisted HTTPS hosts (including after redirects), only JPEG/PNG/WebP up to 2 MB, stored locally |
| Data loss | Soft delete with 30 days to restore, export/import, a monthly backup reminder, and a request for persistent storage |
| Vulnerable dependencies | One runtime dependency (Dexie). Versions are pinned; Dependabot checks weekly |

## Content Security Policy

The production build adds a CSP `<meta>` tag (see `vite.config.ts`):

```
default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self';
connect-src 'self' https://openlibrary.org https://covers.openlibrary.org https://archive.org https://*.archive.org https://www.wikidata.org;
object-src 'none'; base-uri 'none'; form-action 'none'
```

The `connect-src` hosts are only used by the optional lookup (M5), which is off until you turn it on. Covers are downloaded with `fetch`, checked, and stored on the device, then shown from `blob:` URLs, so `img-src` never needs an outside host.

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

There are none, and there must never be any: everything in this repo ships to the browser. If a future feature (like lookup in M5) needs an API key, it can't live in this code.

## Reporting a problem

Open a GitHub issue, or for anything sensitive, use GitHub's private vulnerability reporting on this repository.
