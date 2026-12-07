# consumed: roadmap

**One sentence:** a calm, private place to log everything you read, watch and listen to, and look back on it later.

**Platform:** a mobile-first, installable web app (PWA) that keeps all data on the device. It runs on iPhone, Android and Windows from one codebase. A native iPhone widget needs a Mac and Xcode, so it comes last and is optional.

**Why local-first:** no accounts means no passwords to store, no server to secure, and no data leaving the device. Login, sessions and server security only matter if sync is added (M10).

Each milestone below matches a GitHub milestone, and each bullet group has its own issue.

---

## M0: Foundations
*Purpose, Simplicity.* Decide what the app is and isn't before writing UI.

- **Purpose:** logging takes about 10 seconds, and looking back feels good.
- **Non-goals:** not a social network, no feed or recommendations, no ads or tracking, no streak guilt.
- **Feeling:** calm and warm, like a personal bookshelf or diary.
- **Data model** (`Item`):
  - `id` (UUID), `type` (book, movie, series, podcast, article, game, album, course, other)
  - `title` (required), `creator`, `status` (finished / in progress / abandoned / want to)
  - `dateFinished` (defaults to today), `rating` (optional, 1–5), `note`, `tags[]`, `cover`
  - `createdAt`, `updatedAt`, `deletedAt` (soft delete)
- **Schema version** stored with the data so later changes can migrate it.
- **Stack:** TypeScript, a small framework (Svelte or React), IndexedDB via Dexie. Few dependencies, pinned to exact versions.
- **Design tokens:** colors, spacing and type sizes defined once, with light and dark variants.
- **Done when:** the app shell runs on a phone and the data schema is written down.

## M1: Fast capture
*Purpose, Agency, Simplicity.* Adding an item is the best part of the app.

- Big ＋ button at the bottom, in thumb reach.
- Only title and type are required. Everything else sits under "More details".
- Type chips show an icon and a text label.
- Date defaults to today, with one tap for "yesterday" or a date picker.
- Keyboard: `N` new, `Enter` save, `Esc` cancel.
- After saving, a toast says "Added *Dune*" with Undo for about 5 seconds.
- Closing the form by accident keeps the draft.
- **Validation** (form and storage layer):
  - Title trimmed, 1–200 characters.
  - Type and status must come from the allowed lists.
  - Rating is a whole number from 1 to 5.
  - Valid date. A future date gets a gentle warning, not a block.
  - Invalid data is rejected, not "cleaned up".
- Error messages are plain and fixed ("Add a title") and never echo the input.
- **Done when:** a book can be logged in 3 taps or fewer, and undone.

## M2: Library and timeline
*Familiarity, Agency.* Find and fix anything easily.

- Home is a timeline grouped by month, newest first. Rows show type icon or cover, title, creator, rating.
- Swipe left to delete, right to edit, with a "⋯" menu that does the same for mouse, keyboard and screen readers.
- Delete shows Undo. Deleted items stay in **Recently deleted** for 30 days.
- Search across title, creator, notes and tags.
- Filter chips for type, status and year, with a visible Clear button.
- Tap a row to open details and edit in place. Saving shows a confirmation.
- Back gesture and browser back work everywhere. Scroll position and filters are kept.
- Friendly empty state with the ＋ button.
- **Done when:** an accidental delete can be undone, and any item can be found in 5 seconds.

## M3: Accessibility and craft
*Flexibility, Craft.* Works for everyone, on every screen.

- Light and dark follow the system setting, with a manual switch.
- Sizes in `rem`; the layout survives 200% zoom and large system text.
- WCAG AA contrast. Color is never the only signal ("4 of 5", not just stars).
- Semantic HTML: headings, `<button>`, `<label>`, landmarks.
- Visible focus rings. Touch targets at least 44 × 44 px.
- From 320 px phones to desktop, no horizontal scroll, landscape works.
- Respects "reduce motion".
- Short, human wording: "Add", "Finished", never "Submit entry".
- **Done when:** every flow works with only a keyboard and with Narrator or VoiceOver, and axe reports nothing.

## M4: Privacy and data safety
*Responsibility.* Your data is yours, safe and portable.

- No account, no analytics, no third-party scripts.
- A plain-language privacy screen.
- Export to JSON and CSV at any time.
- Import treats the file as untrusted: size limit, strict schema check, unknown fields rejected, and a preview ("42 new, 3 duplicates, 1 invalid") before saving.
- A small monthly backup reminder that's easy to dismiss.
- Ask the browser for persistent storage, explaining why.
- User text is rendered with `textContent`, never `innerHTML`.
- Content Security Policy: no inline scripts, own origin only. HTTPS only.
- Dependabot alerts on. No secrets in the code.
- **Done when:** export then import gives identical data, and a malicious import file does nothing harmful.

## M5: Optional cover and detail lookup
*Responsibility, Agency.* Nice covers without giving up privacy.

- Off by default. The toggle says exactly what is sent: only the typed title.
- Books from Open Library (no key). Movies from Wikidata (no key), or TMDB later through a small proxy so the key never ships in the app.
- Lookup never blocks saving, and the app works offline without it.
- Responses are untrusted: check fields, only load images from allowlisted HTTPS domains, cache covers locally.
- Anything lookup fills in can be edited or removed.
- **Done when:** lookup is useful, can be fully off, and the app behaves the same without it.

## M6: Reflection and delight
*Delight, Purpose.* The reason to keep using it.

- Year view: a grid of days colored by type. Tap a day to see what was finished.
- Stats: counts by type and month, top tags, favourite creators, each with a table version for screen readers.
- Monthly recap card ("November: 3 books, 5 films"), saveable as an image.
- "On this day": what you finished a year ago.
- A small animation when something is marked finished, off with reduce motion.
- No guilt mechanics: no lost streaks, no red badges.
- **Done when:** the year view feels good, not like homework.

## M7: Feels like a real app
*Familiarity, Flexibility.*

- Installable: manifest, icons, splash screen. Works fully offline with a service worker.
- Home-screen shortcuts: "Add book", "Add movie".
- Share target: share a link from another app to get a prefilled form (Android and desktop).
- Desktop keyboard shortcuts, with `?` showing the list.
- **Done when:** installed on phone and laptop, and used without thinking.

## M8: Testing and polish
*Craft.*

- Unit tests for validation, import/export and migrations.
- Playwright tests for add/edit/delete/undo, search/filter, and an export-import round trip.
- GitHub Actions: Lighthouse accessibility and performance above 95, axe on every change.
- Use it daily for two weeks, note every friction point, fix the top five.
- **Done when:** you'd happily show it to a friend.

## M9 (optional): Home-screen widget
- iPhone: SwiftUI + WidgetKit ("currently reading", "this month: 4 items"). Needs a Mac or a cloud build.
- Android: a native widget via Capacitor and a little Kotlin.

## M10 (optional): Sync across devices
1. **File sync first:** auto-export to your own OneDrive or iCloud folder. No server.
2. **A real backend, only if needed:**
   - A mature auth provider with passkeys or Sign in with Apple/Google. Never a home-made login.
   - Server-side authorization on every request; deny by default; users only see their own items.
   - Parameterized queries, HTTPS with HSTS, Secure + HttpOnly + SameSite cookies.
   - Secrets in environment variables or a vault. No personal content in logs.
   - Consider end-to-end encryption.

---

## Where each principle shows up

| Principle | Milestones |
|---|---|
| Purpose | M0, M6 |
| Agency (undo, no lock-in) | M1, M2, M5 |
| Responsibility (privacy, security) | M4, M5, M10 |
| Familiarity | M2, M7 |
| Flexibility and accessibility | M3, M7 |
| Simplicity | M0, M1 |
| Craft | M3, M8 |
| Delight | M6 |
