# consumed

A calm, private place to log everything you read, watch and listen to, and to look back on it later.

## Purpose

Logging something takes about 10 seconds, and looking back on it feels good.

## What it is not

- **Not a social network.** No followers, likes or public profiles.
- **Not a feed.** No recommendations, no "trending".
- **No ads or tracking.** No analytics, no third-party scripts.
- **No guilt.** No streaks to lose, no red badges.

## How it should feel

Calm and warm, like a personal bookshelf or a diary. Never like a productivity tool.

## Privacy

Everything you log stays on your device, in your browser's local storage (IndexedDB). An account is optional: signing in with an emailed link keeps a private online copy so your devices stay in step (see [docs/ACCOUNTS.md](docs/ACCOUNTS.md)). Without one, there is no server involved. Optional features that would send anything off the device (like cover lookup, M5) are off by default and say exactly what they send.

## Run it

Requires Node 20 or newer.

```sh
npm install
npm run dev      # open the printed address; --host makes it reachable from your phone on the same Wi-Fi
npm test         # unit tests
npm run check    # type check
npm run build    # production build in dist/ (adds a strict Content Security Policy)
npm run e2e      # browser tests + accessibility checks (first time: npx playwright install chromium)
```

## Reading, watching and your shelf

- **On the go:** everything marked *In progress* sits at the top of the library, with a button to its notebook.
- **Notebook:** every book, film or series has notebook pages you can fill freely, like a scrapbook: text boxes anywhere, photos (with washi tape, polaroid or clip frames), stickers, and a pen to draw over everything. Tap the page and write; drag things to move them, and use the corner to resize. Below the page is one small bar (Write, Photo, Draw, Sticker, Add page); fonts, colours, frames, cropping, layers and the rest appear only when you pick something. Select words to highlight them in pastel colours or save them as a quote; quotes also show on the item's page. Drag a box over several things, like taking a screenshot, or press **Select**, then copy them to any page (also in another notebook), move them, or delete them; Ctrl+A, Ctrl+C and Ctrl+V work too. An empty page has a **Delete empty page** button. Undo and redo cover everything, deleted pages too, until you leave the notebook. Pages autosave.
- **All pages:** tap the page number to see every page small: jump to one, search, drag them into another order, duplicate or delete. In the big notebook, search finds pages by title or by what you wrote.
- **Two pages side by side** when a notebook has two or more and the screen is wide enough; one at a time on a phone.
- **Notebook settings:** always one page or always two, the cover, and the paper for new pages, for each notebook, plus the paper of the page you're on. They are part of backups and sync.
- **Pages from your paper notebook:** **Add page → Page from photo** turns photos of real pages into notebook pages, edge to edge, to write and stick things on. If the page you're on is still empty, the photo goes there; otherwise on a new page after it. Crop each photo to the page first; a photo of an open notebook can be split at the fold into two pages. **Turn** sets one taken sideways upright. A photo that's already on a page can be spread the same way with **Over two pages**. Tap a photo, then **More → Read the text** to have Gemma read the handwriting into text boxes on a new page after it. You check and correct what was read first, and the photo stays. Only that photo is sent, only when you press Read it.
- **Leaf through it all:** every notebook page, book after book, in a notebook that opens and turns its pages (two pages side by side on wide screens). Arrow keys and swiping turn pages. Animations are skipped if your device asks for reduced motion.
- **Covers:** turn on Lookup in Settings to get covers and details from Open Library and Wikidata, or add your own image (“Add a cover image” / “Change cover”). Your photos are shrunk to 600 px and re-saved, which drops hidden data such as location.
- **Your shelf:** everything you've finished, one shelf per genre with each subgenre named along its edge (or by year, type or your own layout), with filters. It shows words read (pages × 250 when there's no word count) and hours of films and series. Audiobooks count as read unless you switch them off.
- **Moods and Revisiting:** tag how something felt (up to five moods), and mark a re-read or rewatch as **Revisiting**; it stays on your shelf and in your totals.
- **Episodes:** follow a series or podcast season by season. Tick episodes off, see what's next and how far along you are, catch up in one go, and fill in seasons from TMDB or Wikidata.
- **Shelf sorting and filters:** sort by your own arrangement, finish date, title, creator, rating, length or when added; filter by mood, rating, status, audiobooks and year, under **View and filter**.
- **Collections and Universes** (in the Library): a collection is something you put together. Universes gathers everything joined by links (sequels, seasons, spin-offs, adaptations) in release order, with how much you've finished.
- **Search keys:** TMDB, IGDB, Google Books and Listen Notes switch on when their keys are added on the server (see `.env.example`; `npm run keys` checks them). Settings → Lookup shows which sources are on.
- **Collections on the shelf:** things that belong together (a show and its spin-offs, a book series) can stand as one stack on your shelf. If they have different genres, each genre's shelf gets a stack with its own share. Press **Make a collection**, choose them, and name it. Hover a stack to fan it out; open it to see everything spread out, then rename it, give it a cover (your own image or one of its members'), reorder it, divide it, combine it with another, add more, or take it apart. Linked items can also be put together from an item's Connections.
- **Genres and subgenres:** type a few letters in the Genre box; picking Romantasy puts it on the Fantasy shelf. Add your own, with a shelf of its own or on another's.
- **Gemma fills in what's missing:** genres, word counts, episodes, lengths and the Animated mark, each one approved before it's saved. Only type, title and creator are sent, and only when you press the button. Settings → Gemma suggestions:
  - **Gemma, built in (default):** the app's server asks Gemma with its own key. Put `GEMINI_API_KEY` (free from aistudio.google.com/apikey) in `.env`, or in the host's environment; it never reaches the browser. The server only passes on this app's own three questions (sorting, missing details, reading a notebook photo), from its own pages, a few a minute per visitor.
  - **Gemma with your own key:** paste a Google AI Studio key in the app instead. The default model is `gemma-4-31b-it`. Titles, authors and types are sent to Google.
  - **Gemma on your computer:** install [Ollama](https://ollama.com), run `ollama pull gemma3`, and start Ollama with `OLLAMA_ORIGINS` set to the app's address. Nothing leaves your device.

  Then press **Ask Gemma** on the Missing details page (linked from Settings and the shelf). You see every suggestion, and can change or untick it before anything is saved.
- **Backups:** Settings → Your data → Back up (JSON) saves everything, covers and notes included. Import takes that file or the spreadsheet (CSV), and shows what will change before saving. Things you already have are only changed where you tick it (genre, status, rating and so on), with Undo.

## Keyboard

| Key | Does |
|---|---|
| N | Add something |
| / | Search |
| Ctrl/⌘ + Enter | Save the form |
| Esc | Close the form or menu, cancel editing |
| Ctrl/⌘ + Z | Undo, while an Undo message is showing |
| ? | Show all shortcuts |

## Install it

consumed is a Progressive Web App. Open it in a browser and choose "Install" (Chrome, Edge) or Share → "Add to Home Screen" (iPhone, iPad). It then works fully offline. On Android and desktop, long-press the icon for **Add book** and **Add movie**, and share a link from another app into consumed to start an entry.

Icons are drawn by `node scripts/make-icons.mjs` (no dependencies).

## Docs

- [ROADMAP.md](ROADMAP.md): the plan, milestone by milestone
- [docs/DATA_MODEL.md](docs/DATA_MODEL.md): what an item looks like and how it's validated
- [docs/SECURITY.md](docs/SECURITY.md): what's protected and how to host it safely
- [docs/VOICE.md](docs/VOICE.md): how the app talks (labels, messages, words we use)
- [src/styles/tokens.css](src/styles/tokens.css): colors, type and spacing (light and dark)
