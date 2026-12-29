# Changelog

## 30 December 2026

- **Pixel-art decorations:** about 75 new pieces (lamps, crystals, potions, plants, creatures, furniture and more), and the old ones redrawn to match. Everything you placed stays where it was.
- **Real light:** candles, lanterns, crystals, fairy lights, neon signs and other lamps light the books and boards around them, each in its own way. While decorating, tap one and choose Settings for its brightness, reach, movement, speed and colour.
- **Room:** Day, Evening or Night, under Decorate → Layouts. Lamps show best at night.
- **Book spines:** press Book spines on the shelf to see only the backs, like a real bookcase, in the colours of their covers. Things stand taller and closer together there.
- **Bigger decorations** on every shelf, and bigger still beside the spines.
- **Your photos as pixel art**, in a polaroid, frame or postcard. Untick Pixel art to see the photo as it is.
- **Fixed:** the first decoration added to an empty shelf wasn't shown or saved.

## 29 December 2026

- **Password sign-in:** choose a password under Settings → Account, then sign in with it on your phone and anywhere else. An emailed link still works the first time, or if you forget it.
- **Backups by date:** a copy of the whole library is kept online for each of the last 14 days you used the app, and the first of every month. Look inside one and bring back what's missing, or everything as it was. Run `supabase/schema.sql` again to switch this on.
- **Shelf decorations and your own shelves** are saved online too.
- **On your phone without a computer:** the app can live at a permanent web address, and open in Expo Go from there. See `docs/PHONE.md`.
- **Zoom:** pinch on a touchpad, or hold Ctrl and turn the mouse wheel, over the shelf or a notebook. There are − and + buttons too. Each remembers its size on your device.
- **Doubles:** the Library offers to remove things that are in it twice, keeping your notes, ratings and covers.
- **Collections:** one with a single thing in it isn't shown; the thing stands as itself. On genre shelves a collection now stands in each subgenre it has two or more things for.
- **Spreadsheets:** a dash in the collection column takes a thing out of its collection.
- **Fixed:** a new device shows your whole library as soon as you sign in. Covers follow, and carry on where they stopped if you close the app.
- **Fixed:** an audiobook with a wide cover covered the text beside it under On the go.

## 26 December 2026

- **Not saved online:** every main page says so when your library is only in this browser, or when syncing fails, with the reason and when it was last saved. An empty library offers to sign in first.
- **Fixed:** the database setup left out a permission that newer Supabase projects need, so nothing was saved online, and the app didn't say. Run `supabase/schema.sql` again if you set it up before today.
- **Fixed:** importing a backup skipped the notebooks of things already in the library, and could leave them out of collections.
- **Sign-in emails:** the message now says when you've reached the hourly limit.

## 23 December 2026

- **Select many things:** drag a box over texts, photos, stickers and drawings, like a screenshot, or press Select (on a phone, draw the box with your finger or tap things). Copy and paste them on any page, in any notebook, in the same places; move them to another page; drag or delete them together. Ctrl+A, Ctrl+C, Ctrl+V and Delete work too.
- **Two pages side by side** in any notebook with two or more pages, when the screen is wide enough. Notebooks where you chose one page or two in Notebook settings stay that way.
- **Turn photos:** a photo can be turned all the way round, not just tilted, and Crop has a Turn button for photos taken sideways.
- **One photo over two pages:** pick a photo of an open notebook and press Over two pages. Put the line on the fold, and each half goes on its own page, meeting in the middle.
- **Delete empty page:** a button appears when you're on an empty page. Undo brings it back.
- **Fixed:** pressing something while a page was still turning could act on the page you were leaving.

## 22 December 2026

- **A calmer notebook:** the notebook fills the screen, with one small bar under it: Write, Photo, Draw, Sticker, Add page. Everything else appears only when you pick a text, photo or sticker, and goes away when you tap elsewhere.
- **Tap and write:** tap anywhere on a page and type. New text has the style you used last, and a box left empty isn't kept.
- **Photos:** put one next to what's on the page, or as a full page. A full page uses the page you're on if it's empty, otherwise a new one after it. Photos on a page can be cropped.
- **All pages:** tap the page number for small pictures of every page. Jump, search, drag into another order, duplicate, delete.
- **Undo and redo** for everything in a notebook, including deleted pages. Quick typing or one drag is one step.
- **Notebook settings** (pages side by side, cover, paper for new pages) are kept for each notebook, and are in backups and sync. The cover you had stays until you pick another.
- **Fixed:** the paper pattern now keeps the same size on every screen. The corner that resizes a photo is no longer under its tape.
- **Pages from your paper notebook:** in a notebook, **Page from photo** makes each photo of a real page into a page of its own, kept sharp enough to read. If the page you're on is still empty, the photo goes on it; otherwise it goes on a new page after it.
- **Cropping and two pages:** each photo can be cropped to just the page. If it shows an open notebook, choose Two pages and put the line on the fold; each side becomes its own page. Photos taller than a page are no longer cut off at the bottom.
- **Search** in the Library and on the Shelf also finds what you've written in notebooks.
- **Read the text:** tap a photo and Gemma reads the handwriting into text boxes on a new page after it: headings, paragraphs, lists and quotes, in the language they were written in. You see and correct it first; unreadable words are marked [?]. The photo stays, and only it is sent, only when you press Read it.

## 16 December 2026

- **Import** also reads the spreadsheet (CSV) from Settings, including one saved again in Excel or Sheets.
- **Updating what you have:** when a file has different details, Import lists them and you tick what to take, such as the genre. There's a list of every change, and Undo.
- **Collections in the spreadsheet:** the CSV has a collection column. Fill it in and import the file to sort many things into collections at once.
- **Collections on genre shelves:** a collection with things in several genres stands on each of those shelves, with only that genre's things in each stack. Opening any of them shows the whole collection.

## 15 December 2026

- **Getting around:** one bar on every main page: Home, Library, Add, Shelf, Notebook. Your year and Settings are in the menu at the top right. The Library holds everything, the Pile, Collections and Universes. Back from a main page goes home in one step.
- **Adding:** title, type, status and Save come first; the rest is under More details. A genre is optional. Manga and Anime can be picked as types.
- **Genres and subgenres:** one searchable box for both. Picking Cyberpunk is enough; Science fiction comes with it. Your own genre can have its own shelf or stand on another's. Tags are no longer shown; old ones are kept, backed up and still found by search.
- **Shelf:** one shelf per genre, in its colour. Each subgenre stands as its own group, with its name on a shade of that colour along the shelf's edge. Romantasy now stands with Fantasy and Dark romance with Romance, along with their decorations and order. Things without a genre wait on "Not sorted yet". Sorting and filters are in one panel and are kept while you look at something. On a phone, press and hold for the menu.
- **Status** changes have Undo, and going between Finished and Revisiting keeps the finish date.
- **Missing details** is one page: look things up, ask Gemma, correct or untick suggestions, ignore what doesn't matter.
- **Item pages** say which collection and universe something is in.
- **Safer data:** covers that fail to download are fetched again and never removed online; links survive when two copies are joined; your own genres and universe names are in backups and sync; an older copy of the app stops instead of overwriting newer data.
- **Fixed:** importing a backup that had collections failed; the manual sync file dropped collections; the filter ball's number ignored the chosen genre; shelves had no name for screen readers.

## 9 December 2026

- **Accounts:** optional email-link sign-in (Supabase) with a private online copy that syncs items, groups and covers.
- **Home:** the fish-eye wall around the energy ball; the ball mixes your genres' colours, glows pale where they gather, and has a watch-style genre screen inside it.
- **Filters:** your own tags and genres (Romantasy, Dark romance, or any you add); filtered walls leave gaps instead of repeating.
- **Shelf:** full width with a board under every row; films and series as discs, VHS tapes and box sets; drag to arrange, your own shelves, decorations with themes and saved layouts.
- **Groups:** things that belong together stand as one stack; rename, cover, reorder, divide, combine and ungroup.
- **Status:** one-tap status on item pages, Revisiting, moods, a Pile tab for things you want to try, and episode tracking for series and podcasts.
- **Search:** one search across TMDB, IGDB, Google Books, Open Library, iTunes, Listen Notes, Crossref, OpenAlex and Wikidata, with previews, duplicate checks and related titles.
- **Connections:** links both ways on item pages; related titles can be added as Want or Finished, with their cover, author and genre.
- **Animated** is a mark on films and series, not a genre.
