# consumed: milestones and pull requests

**Where it stands, 15 December 2026.** The seven priorities chosen from this plan are built:

| Priority | Built | Left for later |
|---|---|---|
| Navigation | Bar on every main page (Home, Library, Add, Shelf, Notebook), menu, Library tabs | |
| Add and edit | Title, type, status, Save; the rest folded away; Undo | Changing several things at once (21) |
| Types, genres, subgenres | Manga and Anime as types; one box for genre and subgenre; no tags | Physical formats and manga volumes (24, 25) |
| Shelf | Coloured shelves, one panel for sorting and filters, menu by touch | Drawing only what's near, for very large libraries (32) |
| Collections and universes | Two clear meanings, "Group" gone, shown on item pages | Suggested stacks (31) |
| Missing details | One page | Finding doubles (37) |
| Phone and sync | Lost covers, links and own genres; older copies stop | Decorations in backups (26); a test on two real devices (41); hosting for the phone app (40) |

Decided along the way, where it differs from the text below:
- **No tags.** Type, genre and subgenre are enough. Old tags are hidden, not deleted.
- **One shelf per genre, no exceptions.** Romantasy stands with Fantasy, Dark romance with Romance.
- **One genre or subgenre per thing,** kept in the field that was already there, so nothing had to be converted.
- **Notebook stays in the bar;** Year and Settings are in the menu instead of a More tab.
- **A genre is optional** when adding.

The rest is the original proposal. The reasons are in [UX_AUDIT.md](UX_AUDIT.md); codes such as B1 point to it. Numbers carry on from M14.

**9 milestones, 42 pull requests.** Size: **S** one small area, **M** a few files, **L** a whole screen or the saved data.

## The order

```
M15 Safe and true
 └─ M16 Shared foundations
     └─ M17 Genres and subgenres
         └─ M18 Everyday tasks
             └─ M19 Richer data
                 └─ M20 The shelf
                     └─ M21 Home and the ball
                         └─ M22 Review details
                             └─ M23 Phone, sync and polish
```

This differs from the brief's phases in two ways. Safety comes first, because some faults lose data today. Genres get a milestone of their own, because search, filters, shelves and AI all depend on them.

## True for every pull request

- Type check, unit tests, browser tests and access checks pass.
- Looked at 320, 375, 390, 430, 768 and 1280 px, light and dark, with reduced motion, and by keyboard.
- Works with an empty library and with 500+ items, online and offline.
- A change to saved data comes with a test that opens an old library and an old backup and finds everything still there.
- Nothing you typed is renamed, joined or dropped without your yes.
- AI, outside databases and accounts stay optional. No analytics. No new outside package without a reason.
- No new setting to cover for a poor default, and no button that does nothing.
- The changelog, and any document it makes out of date, are updated.
- It says what was tested and what wasn't.

---

## M15: Safe and true

*Stop losing information and say only what's true.*

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 1 | Keep finish dates; Undo on status changes | A1 | | S | Finished → revisiting → finished leaves the date alone, and Undo restores status, date and rating |
| 2 | Sync never loses covers, links or collections | A2, A4 | | M | A failed cover is fetched again later, and joining two copies keeps every link |
| 3 | Older copies can't overwrite newer data | A3 | | M | An older copy says "Update the app first" and changes nothing |
| 4 | Honest privacy text and security document | A6 | | S | Every sentence is right with account, search and AI each on or off |
| 5 | Quick fixes: ball counts, sideways page, "On the go", AniList | E5, E7, G4 | | S | The ball's number equals what appears after choosing it; nothing slides sideways at 320 px |

**Care:** PR 3 must be on all your devices before PR 12.

## M16: Shared foundations

*One word, one filter, one way around.*

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 6 | One list of types, statuses and words | C1, G5, N2 | | M | Anime and manga are named and counted the same on every screen and can be chosen in the form; "Category" and "Group" are gone |
| 7 | One search and filter engine | E1, E2, N2 | 6 | L | "Romance" finds every romance; original titles, status, type and collections work; a small typo is forgiven; the four old filters are gone |
| 8 | Labelled bar: Home, Shelf, Add, Library, More | F4, G1, G2, G3, N1 | 6 | M | Main pages are one tap apart; every control has words and is at least 44 px; Back goes back; old addresses work |
| 9 | Design guide and shared pieces: buttons, chips, menus, empty and loading states, icons, saved preferences | M3, N2 | | M | No screen has its own copy of a chip, menu or storage code, and screens look the same side by side |
| 10 | Documents: information architecture, architecture, user flows; old ones corrected; unused code removed | N4, N5 | 6, 8, 9 | S | Someone new can answer the six developer questions from the documents alone |

## M17: Genres and subgenres

*Say exactly what something is, in one small picker.*

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 11 | One genre list, with parents, other spellings, and clear lines between genre, tag, mood and type | B1, B4, B5, B6, N2 | 6, 7 | M | "Horror" finds psychological horror; "sci-fi" and "SciFi" lead to Science fiction; Disturbing is a mood |
| 12 | Save several genres and subgenres, one main; your own genres and colours travel with the library | A5, B1, B2 | 3, 11 | L | Old libraries and backups open unchanged; export then import is identical; a second device shows your own genres |
| 13 | One searchable picker | B1, B3 | 9, 12 | M | Any genre or subgenre takes a few letters and one tap; at most five suggestions before typing; your own can be added from the same box |
| 14 | Tidy-up: possible doubles, Manga as a genre, ages and labels | B4, B5 | 12 | M | Each change shows before and after, with accept, skip and Undo; nothing happens by itself |

**Care**
- The old single-genre field is kept and always holds the main genre, so older files and tools still work.
- Romantasy and Dark romance stay as you marked them, on the shelves they have now.
- A safety backup is offered before PR 12 changes anything.

## M18: Everyday tasks

*Add in about ten seconds, change in one or two taps, find at once.*

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 15 | One search for adding anything | D3, D4, H7, N3 | 6, 9 | M | Every result shows cover, title, original title, creator, year and type; "Add it yourself" keeps what you typed and the type |
| 16 | Quick add: title, type, status; the rest under More, only what fits the type | B6, D1, D2, D5, D6, N1 | 6, 9, 13 | L | A typed title is saved in two taps; the draft survives closing; Undo and Add another follow; nothing you typed is replaced |
| 17 | Help while searching your library | E4 | 7 | M | Suggestions and recent searches appear; results are grouped; arrow keys work; each box says what it searches |
| 18 | Status: next step as one button, the rest in a menu | F1 | 1, 9 | M | Any status takes one or two taps, with Undo |
| 19 | Item page: object, next step, facts you can change in place, notebook, connections | F2 | 13, 18 | L | Genre, rating, tags and date change without the full form; the notebook is one tap away |
| 20 | Library: filters, sort and position are kept | E2, E3 | 7, 8 | M | Filter, open an item, go Back: same list, same place; "horror books and films" takes three taps at most |
| 21 | Change several at once | F3 | 13, 20 | M | Set genre, status or tags on 50 things in one go, and undo it in one go |
| 22 | Pile: shared filter, Start in one tap, Add saves as Want | F4 | 7, 8, 16 | S | Nothing finished ever shows in the Pile |

## M19: Richer data

*Formats, volumes, dates, and your shelf in every backup.*

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 23 | Dates: added, started, first finished, revisits | A1, D5 | 3, 16, 18 | L | Wants have no finish date; Year counts first finishes as before; revisits are listed |
| 24 | My copies: one or several physical formats | C2, H7 | 3, 16 | L | A DVD and a Blu-ray sit on one film; you choose which one stands on the shelf; the rest keep their look |
| 25 | Manga and book volumes | C3 | 3, 24 | L | Tick volumes owned and read; the shelf draws the ones you have; joining old separate volumes is offered, with Undo |
| 26 | Shelf layouts, decorations, universe names and ignored details in backups and sync | A5, J3 | 3 | L | Restoring on an empty device brings back the same shelf |

**Care:** these fields are optional and start empty. Nothing is guessed. Existing dates are kept as they are. Copies from browser storage happen once, and the old copy is kept for one version.

## M20: The shelf

*A place, not a control panel.*

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 27 | Split `Shelf.svelte` by job; nothing visible changes | N1 | 7, 9 | L | Screens match before and after, and all shelf tests pass |
| 28 | Slim top; one Arrange mode for order, size and decorations; back to the default | H1, H6 | 27 | L | At 375 px the first shelf shows without scrolling; nothing moves outside Arrange; "Put back as it was" can be undone |
| 29 | One menu on every object, touch included | H5 | 18, 27 | M | Everything a right-click offers works by touch and keyboard |
| 30 | Together: collections and universes on one page | H2, H4 | 8, 27 | L | Every collection, universe, name, cover and order is still there; a stack shows how many it holds; Back closes it |
| 31 | Suggested stacks from links | H3 | 30 | S | Yes, no and "not again" work, and nothing is stacked by itself |
| 32 | Draw only what's near; small covers; load heavy parts when needed | M1, M2 | 20, 27 | L | 2,000 items scroll without stalls on a mid-range phone; dragging to a far shelf still works |

## M21: Home and the ball

*Same look, easier to read.*

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 33 | Wall and Energy: first-time hint, loading state, rest when covered | G3, I1, I3 | 8, 9 | M | Looks the same side by side; speed and battery measured before and after; a still version for reduced motion |
| 34 | Filter ball: several genres and subgenres, active filters as words, plain list beside it | E6 | 7, 13, 20 | M | Horror books and films by ball, list or keyboard, with the same answer in Library and Shelf |
| 35 | Opening: same design, less often | I2 | | S | Never delays the library; skippable; respects reduced motion; timed on a phone |

## M22: Review details

*Help that waits until you want it.*

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 36 | One Review page for missing details, databases and AI, subgenres included | J1, J2, J3 | 8, 13, 26 | L | Each suggestion shows now, suggested and source, with Approve, Edit and Ignore; what's ignored stays ignored; it says what is sent; works with AI off |
| 37 | Possible doubles and details that disagree | J4 | 36 | M | Joining keeps notes, notebook, links and copies, and can be undone; "Not the same" is remembered |

## M23: Phone, sync and polish

| PR | What | Fixes | Needs | Size | Done when |
|---|---|---|---|---|---|
| 38 | Your data: where it is, what's in step, what's waiting, back up, move to another device | K1, K2, L2 | 2, 4, 26 | L | Shows here, online and waiting; signing in with a full library never loses anything; each failure says what to do |
| 39 | Settings in four groups | K3 | 36, 38 | S | Nine sections become four, with no new settings |
| 40 | Phone app: hosted address, Back, status bar, backup and restore | L1, L2, L3, L4 | 38 | L | Works away from home and offline after the first visit; a backup made on the phone opens on the computer |
| 41 | Two devices at once: conflicts and doubles | | 2, 3, 38 | M | Tested on two real devices: both edit, one offline, one deletes; nothing disappears silently |
| 42 | All 14 scenarios, every width, contrast, screen reader; fixes; final documents | M4 | all | M | Each scenario is tried by a person who hasn't used the app, and the results are written down |

**Care:** PR 40 needs a place to host the app. That is your account and your choice, so it waits for you.

---

## The brief, section by section

| Section | Where it's covered |
|---|---|
| 1 Vision | The audit's "leave as it is" list; rules for every PR |
| 2 Audit | UX_AUDIT.md |
| 3 Navigation | 6, 8, 10, 20 |
| 4 Adding | 15, 16 |
| 5 Types, formats, genre, **subgenre**, tags, mood | 6, 11 to 14, 24, 25 |
| 6 Shelf, collections, universes | 24 to 32 |
| 7 Home, Energy, ball, opening | 5, 33 to 35 |
| 8 Everyday friction, status, Pile | 1, 18 to 22 |
| 9 Gemma | 36, 37; related titles stay as they are |
| 10 Search | 7, 17, 20 |
| 11 Design system | 9 |
| 12 Phone | Every PR; 8, 29, 40, 42 |
| 13 Developer experience | 6, 7, 9, 10, 27 |
| 14 Data, accounts, sync | 2, 3, 26, 38, 41 |
| 15 Access and speed | Every PR; 32, 33, 42 |
| 16 Fewer choices | 8, 13, 16, 18, 28, 39 |
| 17 The 14 scenarios | Table in the audit; 42 |
| 18 Phases | Same content, safety and genres moved earlier |
| 19 Rules | "True for every pull request" |
| 20 Documents | 9 (design system), 10 (the others), 42 (final) |

## Main trade-offs

| Choice | Instead of | Why | Cost |
|---|---|---|---|
| A subgenre is a genre with a parent | A separate field | One picker, nothing to convert | Your own genres must travel with the library |
| Volumes inside one manga | One entry per volume | 20 volumes stay one story | No separate rating or notebook per volume |
| Copies inside one item | One entry per edition | No doubles | A copy has few facts of its own |
| Two kinds on one page | Merging collections and universes | They mean different things | Two words to learn |
| Keep both kinds of sync | Dropping file sync | Some want no account | More to test |

## Your decisions

**Before M17**
1. **Subgenres as described?** One list, with parents. I suggest yes.
2. **Where does a new subgenre stand?** I suggest on its main genre's shelf, while Romantasy and Dark romance keep their own.

**Before M18**

3. **Genre optional when adding?** I suggest yes.
4. **Search when adding:** ask once at the first add, or stay off as now? I suggest asking once.

**Later**

5. **Bar: Home, Shelf, Add, Library, More?** I suggest yes. (PR 8)
6. **Manga volumes inside one entry?** I suggest yes. (PR 25)
7. **One thing in several collections?** I suggest not yet. (PR 30)
8. **Opening at most once a day after the first time?** I suggest yes. (PR 35)

## If you want less

- **Smallest useful set:** PRs 1 to 5.
- **Genres and subgenres soonest:** PRs 1 to 7, 9, then 11 to 13.
- **Can wait longest:** PRs 14, 31, 35, 37.
