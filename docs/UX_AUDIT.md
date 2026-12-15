# consumed: audit

15 December 2026, branch `m14-filter-ball` at `fa2acd2`. This describes the app before the changes of 15 December 2026; what was built since is at the top of [UX_ROADMAP.md](UX_ROADMAP.md).

This is the second version. The first missed subgenres and several other parts of the brief. This one was checked against its full text, section by section.

**How it was done.** I read the code, documents and tests, then used the app with 520 made-up items at 320, 375 and 1280 px wide. Each of the 67 problems is marked **Seen** (it happened in the running app) or **Read** (it follows from the code; I didn't make it happen).

**Not checked:** a real phone; 390, 430 px and tablet widths; a screen reader; sync between two real devices; live AI suggestions; dragging by touch; battery and frame rate; the notebook's editing tools in depth.

## 1. Most serious problems

1. Changing status replaces your finish date, with no Undo (A1).
2. Sync can lose a cover, and an older copy could overwrite newer data (A2, A3).
3. The privacy text isn't true any more (A6).
4. There are no subgenres, only one genre each, and the picker is a wall of buttons (B1, B2, B3).
5. You can't save with only a title and type (D1, D2).
6. Search misses genres, collections and status, and every screen filters differently (E1, E2).
7. On a phone, the first object on the Shelf is below the first screen (H1).
8. Icons have no words, and several pages lead nowhere (G1, G2).
9. There are no physical formats, no second copies and no manga volumes (C2, C3).
10. Your shelf layout and own genres aren't in backups (A5).

## 2. Most confusing ideas

- **Genre, category, type, format, tag and mood** aren't kept apart.
- **Collection, group, stack, universe and connection** all mean "these belong together".
- **Shelf** means a page, the whole library, and the Save button.
- **Library, Home's plain list and Shelf** are three lists of the same things.
- **Date** means finished, added or changed, depending on status.

## 3. Where needless steps come from

- Required genre, and 30 controls for every add.
- Filters and positions that are forgotten.
- The full form for changing one fact, and no way to change several things at once.
- Going through Home to get from Shelf to Library.
- "Fix it" that sends you to Settings.

## 4. What to bring together

- Four filters into one.
- Genre and Category into one picker.
- Collections and universes onto one page.
- Missing details, database search and AI into Review.
- Backup, account and file sync into Your data.
- Home's plain list into the Library.
- Two title lookups into one.

## 5. What to leave as it is

The wall and its fish-eye, Energy and the eclipse, the ball's look, the CNSMD design, the objects, decorations, the notebook, episodes, related titles, import preview, 30-day Recently deleted, checks on everything saved, Undo for deletes, working offline, and the Year page's content.

## 6. Problems in how it's built

See section N. In short: very large files, the same rule written several times, preferences stored outside the library, and documents that are behind.

## 7. Proposed shape

```
  Home          Shelf          ( + )         Library         More
   |              |                             |              |
  wall          Shelf                        everything      Notebook
  + ball        Pile (want)                  search          Year
                Together                     filters         Review
                 ├ Yours (collections)       several at once Your data
                 └ Stories (universes)                       Settings
```

- **Home** is for wandering, **Shelf** for your physical place, **Library** for finding and changing.
- The bar is at the bottom on phones and the top on wide screens, always with words. One filter follows you.
- The notebook is also one tap from every item.

Today:

```
 Home ── icons ── Library, plain list, Shelf, Notebook, Year, Settings
                                         └── Pile, Collections, Universes
 Every other page: Back only
```

### How the ideas relate

| Idea | Question it answers | Example | How many |
|---|---|---|---|
| Type | What is it? | Anime, film, fan fiction | One |
| Copy | How do I have it? | DVD, paperback, vinyl | None or several |
| Genre | What kind? | Horror | None or several, one main |
| Subgenre | What kind exactly? | Psychological horror | None or several |
| Tag | What's in it? | Found family | Any |
| Mood | How did it feel? | Nostalgic | Up to five |
| Yours | What do I put together? | Comfort films | Your choice |
| Stories | What is connected? | Adventure Time | From links |
| Notebook | What do I remember? | Photos, quotes | One per item |

### How genres and subgenres would work

**The rule: a subgenre is a genre with a parent.** There is one list and one picker, not a second field to fill in.

- Type "psych" and you see **Psychological horror**, with *Horror* in small letters. One tap adds it.
- Filtering or searching Horror finds it too. Filtering Psychological horror finds only that.
- After you choose Horror, three or four of its subgenres appear as a hint you can ignore.
- The first genre is the main one and decides shelf and colour. You can make any other the main one.
- A genre of your own can have a parent or stand alone.
- Databases and AI may suggest. Only you approve.

| Genre | Subgenres to begin with |
|---|---|
| Fantasy | Dark fantasy, Romantasy, Cosy fantasy, Epic fantasy, Urban fantasy |
| Romance | Romantasy, Dark romance, Gothic romance, Historical romance, Romantic comedy |
| Horror | Psychological horror, Gothic horror, Supernatural horror, Folk horror |
| Science fiction | Cyberpunk, Dystopian, Space opera |
| Mystery | Cosy mystery, Detective, Noir |
| Thriller | Psychological thriller, Spy thriller |
| Crime | True crime, Heist |

Romantasy has two parents, so it is found under both Fantasy and Romance. Time travel and found family describe what's in a story, so they stay tags.

**Your library:** anything marked Romantasy or Dark romance today stays exactly that, on the shelf it has now. It also turns up under its parent.

**Why not a separate subgenre field?** It would need a second control, rules for what goes where, and a guess for everything you already have. The cost of one list is that your own genres must travel with the library. PR 12 does that.

## 8. Order of work

Safety, foundations, genres, everyday tasks, richer data, shelf, home, details and AI, then phone and sync. The roadmap has the steps.

## Every screen

| Screen | Purpose and when | Own page? | Repeats | Too many choices? | Next step clear? | Fewer steps possible? | Words clear? | Phone and desktop alike? | Fits the vision? |
|---|---|---|---|---|---|---|---|---|---|
| Home | Wandering; any visit | Yes | Plain list repeats the Library | Header, yes | No hint | Yes, filtering | Icons only | Yes | Strongly |
| Library | Finding one thing; often | Yes | Shelf's filters | Fair | Yes | Yes | "Your shelf is empty" here | Slides sideways on phones | Plain but needed |
| Shelf | Enjoying and arranging | Yes | Library's search | Yes | No, objects come last | Yes | "Category" | No menu on touch | Strongly, once visible |
| Pile | Choosing what's next | Tab | Own filter | No | Yes | No Add here | Yes | Yes | Yes |
| Collections | Your own sets | Tab | Universes | No | Yes | Four ways to make one | Also "group" | Yes | Yes |
| Universes | Following a story | Join with Collections | Collections, Connections | No | Partly | Could be suggested | Needs explaining | Yes | Yes |
| Item page | One thing | Yes | Status is also in the form | Five equal buttons | No | Yes, change in place | "Category"; "Book" for manga | Not compared | Yes |
| Add, Edit | Recording; often | Sheet | Genre twice, two lookups | Yes, 30 | Save is clear | Yes | "What did you finish?" | Long on phones | Must be lighter |
| Notebook | Remembering | Yes, and from items | No | Not studied in depth | Yes | Link it from lists | Yes | Not checked | Strongly |
| Year | Looking back | Yes | Shelf totals | No | Yes | No | Yes | Yes | Yes |
| Recently deleted | Getting things back | Under Your data | No | No | Yes | No | Yes | Not compared | Yes |
| Settings | Managing; rarely | Yes | Missing details | Nine sections | No | Yes | Partly technical | Long | Neutral |
| Opening | A moment of character | Yes | No | No | Skip | Play it less often | Yes | Phone speed unknown | Strongly |

**Pop-ups.** There are five dialogs (add, crop, collection, recently deleted, shortcuts), plus panels on the Shelf. That number is fine. A collection should have its own address so Back closes it (PR 30).

**Measured with 520 items**

| | Phone, 375 px | Desktop, 1280 px |
|---|---|---|
| First object on the Shelf | 1,136 px down, screen 812 | 626 px down, screen 800 |
| Page length, Library | 45,647 px | 47,019 px |
| Page length, Shelf | 52,337 px | 13,860 px |
| Page elements, Library | 13,642 | 13,642 |
| Page elements, Shelf | 5,141 | 4,601 |
| Page elements, Home | 995 | 1,079 |

The test library had more in progress (104) than a real one would, which adds to the Library's numbers.

## Your 14 scenarios today

These are my judgement from using and reading the app, not tests with people.

| # | Scenario | Today | Why | PR |
|---|---|---|---|---|
| 1 | Understand it without help | Partly | Warm empty page, but no words on the icons | 8, 33 |
| 2 | Add a book in 10 seconds | Unlikely | Genre required, search off | 15, 16 |
| 3 | Add fan fiction without confusion | Mostly | It's its own type, but the form is long | 16 |
| 4 | Add an anime, not a series | Only through search | The form lacks Anime | 6 |
| 5 | Add a DVD without a second record | No | No formats | 24 |
| 6 | Find one thing in a large library | By title or creator | Other facts and typos fail | 7, 17 |
| 7 | Change status without the form | Yes, with a fault | Loses the date | 1, 18 |
| 8 | All horror books and films | On Home only | Library lacks genre | 7, 20, 34 |
| 9 | Make a collection | Yes | Four ways, one explained | 30 |
| 10 | Open and understand a universe | Partly | Hidden behind the Shelf | 30 |
| 11 | Decorate without disturbing | Mostly | No "put back as it was" | 28 |
| 12 | Approve missing details | Partly | Four places, no editing | 36 |
| 13 | Back up and restore | Mostly | Shelf layout not included | 26, 38 |
| 14 | Same library on another device | Partly | Doesn't show what's missing | 2, 38, 41 |

## Problems in detail

### A. Losing or misusing information

**A1. Changing status replaces the finish date** · Critical · *Seen*
- **Where:** `QuickStatus.svelte`
- **Now:** An item finished on 8 February 2024 was set to Revisiting and back to Finished. Its date became 15 December 2026, with no Undo.
- **Why it's a problem:** One stray tap rewrites your history. Year and "a year ago today" follow it.
- **Change:** Keep the first finish date. Offer Undo on every status change. Later, record each revisit.
- **Saved data changes:** Not for the fix; yes for revisits
- **Care for existing libraries:** Dates already replaced can't be worked out, but an older backup can show them
- **PR:** 1, 23

**A2. Sync can lose a cover** · Critical · *Read*
- **Where:** `cloud/cloudSync.ts`
- **Now:** If a cover fails to download, the item is saved here without it and nothing is said. Your next edit here then removes the online cover.
- **Why it's a problem:** A weak connection can delete pictures you chose.
- **Change:** Remember "cover still to fetch". Delete online only when you removed it.
- **Saved data changes:** A small local mark
- **Care for existing libraries:** None needed
- **PR:** 2

**A3. An older copy can overwrite newer data** · Critical before any data change · *Read*
- **Where:** `cloudSync.ts`, `sync.ts`
- **Now:** Files from a newer version are refused, but account sync labels everything with the current version. Items with unknown fields are skipped and can later be saved over.
- **Why it's a problem:** Adding genres or formats could lose them on a device that hasn't updated.
- **Change:** Keep a version online. Older copies stop and ask for an update.
- **Saved data changes:** A version mark online
- **Care for existing libraries:** Must be on every device before PR 12
- **PR:** 3

**A4. One thing with two ids** · High · *Read; merge tried with two made-up items*
- **Where:** `sync.ts`
- **Now:** The same thing added on two devices becomes one, under one id. Links and collections using the other id lose it.
- **Why it's a problem:** Stacks and universes quietly shrink.
- **Change:** Move those references when merging, and say what was joined.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 2

**A5. Your shelf and own genres live on one device** · High · *Read*
- **Where:** `decor/store.ts`, `genres.ts`, `universes.ts`, `missingIgnore.svelte.ts`
- **Now:** Layouts, order, decorations, own genres and colours, universe names and ignored details are in neither backups nor sync.
- **Why it's a problem:** A full backup doesn't bring back the place you built.
- **Change:** Make them part of the library.
- **Saved data changes:** Yes
- **Care for existing libraries:** Copied across once; the old copy is kept for one version. Decoration photos need a size check
- **PR:** 12, 26

**A6. The privacy text is wrong** · Critical · *Seen*
- **Where:** `Settings.svelte`, `Library.svelte`, `docs/SECURITY.md`
- **Now:** "There's no account and no server" and "Nothing is sent anywhere", though accounts, search and AI exist.
- **Why it's a problem:** Trust depends on this being true.
- **Change:** Say what is sent, when and to whom, according to what is on.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 4


### B. Genres, subgenres, tags and moods

**B1. There are no subgenres** · High · *Read*
- **Where:** `genres.ts`, `model.ts`
- **Now:** Nothing records one. When a database says cyberpunk it becomes Science fiction, and psychological horror becomes Horror. Romantasy and Dark romance sit as equals beside Fantasy and Romance.
- **Why it's a problem:** You can't say or find exactly what something is, and useful detail is thrown away.
- **Change:** Let a genre have a parent. Choosing Psychological horror also counts as Horror. Always optional.
- **Saved data changes:** Yes
- **Care for existing libraries:** Nothing you chose is rewritten; see "How genres and subgenres would work"
- **PR:** 11, 12, 13

**B2. Only one genre each** · High · *Read*
- **Where:** `model.ts`
- **Now:** `genre` holds a single name.
- **Why it's a problem:** A horror romance must pick a side, then hides from half your filters.
- **Change:** Several genres, the first one the main one.
- **Saved data changes:** Yes
- **Care for existing libraries:** Today's genre becomes the main one and keeps its old field, so older files still open
- **PR:** 12

**B3. The picker shows everything at once, twice** · High · *Seen*
- **Where:** `ItemFields.svelte`
- **Now:** 15 genre buttons for a book, plus your own, then a second "Category" box further down.
- **Why it's a problem:** Long to read, and two controls for one fact.
- **Change:** One search box: five likely ones for this type, then your own, then results. Type a new name to make it yours.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 13

**B4. Types, ages and labels sit among genres** · Medium · *Read*
- **Where:** `genres.ts`
- **Now:** Manga is a type. Young adult and Children's are ages. Classics is a label.
- **Why it's a problem:** Mixed questions give unclear answers.
- **Change:** Manga as a type only; ages and Classics offered as tags.
- **Saved data changes:** Values only
- **Care for existing libraries:** Offered for you to accept, never silent
- **PR:** 11, 14

**B5. One genre under several spellings** · Medium · *Read*
- **Where:** `genres.ts`, imports
- **Now:** Capitals are matched for your own genres, but another spelling you type, such as "SciFi", or one from an import, stays separate.
- **Why it's a problem:** Filters split one genre into several.
- **Change:** Other names for a genre lead to the same one. Possible doubles are shown for you to join.
- **Saved data changes:** Values only
- **Care for existing libraries:** You confirm each join, with Undo
- **PR:** 11, 14

**B6. Genre, tag and mood overlap** · Medium · *Read*
- **Where:** `ItemFields.svelte`, `model.ts`
- **Now:** "Dark" is a mood, part of a genre's name, and can be a tag. Nothing explains the difference. Disturbing isn't offered as a mood.
- **Why it's a problem:** The same idea gets filed in three places.
- **Change:** Plain questions: What kind? (genre) What's in it? (tags) How did it feel? (mood). Add Disturbing.
- **Saved data changes:** One new mood
- **Care for existing libraries:** Safe once A3 is in place
- **PR:** 11, 16


### C. Types, formats and volumes

**C1. Anime and manga are types in some places only** · High · *Read*
- **Where:** `ItemFields`, `ItemDetail`, `Collections`, `GroupView`, `YearView`, `FindPanel`, shelf by type
- **Now:** Filters know both. The form offers Manga but not Anime. Pages and collections say "Book" or "Series". "Add it yourself" from a Manga or Anime search keeps only book or series.
- **Why it's a problem:** You can't tell an anime from a series when adding by hand.
- **Change:** One list of types, used everywhere.
- **Saved data changes:** No
- **Care for existing libraries:** Existing tags keep working
- **PR:** 6

**C2. No physical format, and no way to own two** · High · *Read*
- **Where:** `model.ts`, `MediaObject.svelte`
- **Now:** The object follows the type: films are DVDs, albums are records. The duplicate warning offers only "add anyway".
- **Why it's a problem:** A DVD and a Blu-ray of one film need two records.
- **Change:** "My copies" on an item: none, one or several (paperback, hardcover, DVD, Blu-ray, VHS, CD, vinyl, digital, zine). You choose which one stands on the shelf.
- **Saved data changes:** Yes, optional
- **Care for existing libraries:** Nothing is guessed; objects look as they do now until you choose
- **PR:** 24

**C3. Manga has no volumes** · High · *Read*
- **Where:** `model.ts`, `MediaObject.svelte`
- **Now:** The volumes drawn on the shelf are decoration. You can't say which you own or have read.
- **Why it's a problem:** Your brief asks for individual volumes. Today a 20-volume series is either 20 entries or one vague one.
- **Change:** One entry with volumes to tick, like episodes. The shelf draws the ones you have.
- **Saved data changes:** Yes, optional
- **Care for existing libraries:** Volumes already added separately stay; you are offered to join or stack them
- **PR:** 25


### D. Adding

**D1. Genre is required** · High · *Seen*
- **Where:** `draft.ts`, `ItemFields.svelte`
- **Now:** With only a title and type: "Pick a genre, or add your own."
- **Why it's a problem:** Breaks the ten-second promise in your readme.
- **Change:** Ask only for title, type and status.
- **Saved data changes:** No
- **Care for existing libraries:** Reverses an earlier choice, so it needs your yes
- **PR:** 16

**D2. Too much at once** · High · *Seen*
- **Where:** `AddSheet`, `ItemFields`
- **Now:** 30 controls. The form is 1,165 px tall on an 812 px phone.
- **Why it's a problem:** Every add begins with reading.
- **Change:** Essentials first. More shows only what fits the type.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 16

**D3. Search is off until you find the switch** · High · *Seen*
- **Where:** `AddSheet.svelte`
- **Now:** A new user sees an empty form and a "Turn on search" link.
- **Why it's a problem:** The fastest way to add is hidden.
- **Change:** Ask once, in one sentence, at the first add. Off stays a full answer.
- **Saved data changes:** No
- **Care for existing libraries:** Needs your decision: privacy against speed
- **PR:** 15

**D4. Results leave out useful facts** · Medium · *Read*
- **Where:** `search/FindPanel.svelte`
- **Now:** No original title. A detail such as "Expansion" can replace the type.
- **Why it's a problem:** Hard to tell a film from a series of the same name.
- **Change:** Always show type, year, creator, and the original title when it differs.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 15

**D5. Wants get a finish date** · Medium · *Read*
- **Where:** `ItemFields`, `model.ts`
- **Now:** A date is required for every status and starts as today.
- **Why it's a problem:** One field means three things.
- **Change:** Ask only when finished. "Added" comes from when it was created.
- **Saved data changes:** Together with revisits
- **Care for existing libraries:** Existing dates are kept
- **PR:** 16, 23

**D6. Wording and flow** · Medium · *Seen*
- **Where:** `AddSheet.svelte`
- **Now:** "What did you finish?" and "Add to shelf" also appear for wants. There is no "Add another".
- **Why it's a problem:** Small doubts every time.
- **Change:** "Title" and "Save", with Add another beside Undo.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 16


### E. Finding

**E1. Search misses most facts** · High · *Seen*
- **Where:** `library.ts`
- **Now:** "Romance" found 0 of 58. A collection's name and "finished" also found 0.
- **Why it's a problem:** It looks as if things are gone.
- **Change:** Search title, original title, creator, genre, subgenre, tags, type, status, collection and universe. Forgive a small typo.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 7

**E2. Four different filters** · High · *Read*
- **Where:** `Library`, `Shelf`, `filterBall.ts`, `Pile`
- **Now:** Each is written apart. The Library has no genre filter.
- **Why it's a problem:** "All horror books and films" works on Home only.
- **Change:** One shared filter.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 7, 20

**E3. Filters and positions are forgotten** · High · *Seen on the Shelf*
- **Where:** `Shelf.svelte`, `App.svelte`
- **Now:** A shelf search was gone after leaving and returning.
- **Why it's a problem:** You start again each time.
- **Change:** Keep search, filter, sort and scroll position with the page.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 20

**E4. No help while searching** · Medium · *Read*
- **Where:** `Library`, `Shelf`
- **Now:** No suggestions, recent searches or grouping, and it isn't clear what each box covers.
- **Why it's a problem:** You must recall exact words.
- **Change:** The Library searches everything; other boxes say "Search this shelf". Add suggestions, recent searches kept on this device, grouped results and arrow keys.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 17

**E5. The ball counts wrong** · High · *Seen*
- **Where:** `FilterBall.svelte`
- **Now:** It said 0 Manga with 52 and 0 Anime with 26. "156 Literature" includes manga that choosing it leaves out.
- **Why it's a problem:** A signature control gives false answers.
- **Change:** Count with the filter itself.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 5

**E6. The ball must be learned** · Medium · *Seen*
- **Where:** `FilterBall.svelte`
- **Now:** Types sit on a turning ring, genres behind a pencil, and only one genre can be chosen.
- **Why it's a problem:** To find horror books and films you must first discover the pencil.
- **Change:** Keep the ball. Show active filters as removable words, allow several genres, and offer the same filter as a plain list.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 34

**E7. Manga search may fail without the search service** · Medium · *Read*
- **Where:** `vite.config.ts`, `public/_headers`
- **Now:** AniList isn't on the built app's list of allowed sites.
- **Why it's a problem:** It looks like "nothing found".
- **Change:** Allow it.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 5


### F. Everyday actions

**F1. Five equal status buttons** · High · *Seen*
- **Where:** `QuickStatus.svelte`, `ItemFields`
- **Now:** Want to try, In progress, Finished, Revisiting and Stopped share one block.
- **Why it's a problem:** The likely next step doesn't stand out, and all five invite stray taps.
- **Change:** One button for the next step, the others in a menu with a short explanation. All five stay.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 18

**F2. Small changes need the full form** · High · *Read*
- **Where:** `ItemDetail.svelte`
- **Now:** Genre, tags and date need Edit. The quick stars disappear once something is rated.
- **Why it's a problem:** A big form for a small change.
- **Change:** Tap a fact to change it in place.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 19

**F3. No changing several at once** · High · *Read*
- **Where:** `Library`, `Shelf`
- **Now:** Choosing several on the Shelf is only for making a collection.
- **Why it's a problem:** Fixing the genre on 50 things means 50 forms.
- **Change:** Select several, then change status, genre, tags or collection, or delete, with one Undo.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 21

**F4. The Pile is tucked away** · Medium · *Seen*
- **Where:** `Pile.svelte`
- **Now:** Reached only through the Shelf, with its own type filter and no Add.
- **Why it's a problem:** "What's next" should be easy.
- **Change:** Remember the last tab, use the shared filter, let Add save as Want, and Start in one tap.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 8, 22


### G. Getting around

**G1. Icons without words** · High · *Seen*
- **Where:** `App.svelte`
- **Now:** Up to six in the header, some under 44 px on a 375 px screen.
- **Why it's a problem:** You have to remember what ▤ and ▦ mean.
- **Change:** A bar with words.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 8

**G2. Dead ends** · High · *Seen*
- **Where:** `App.svelte`
- **Now:** Shelf, Pile, Collections and Year offer only Back, which goes home.
- **Why it's a problem:** Shelf to Library takes a detour.
- **Change:** The bar stays on every main page, and Back means back.
- **Saved data changes:** No
- **Care for existing libraries:** Old addresses keep working
- **PR:** 8

**G3. Two plain lists** · Medium · *Seen*
- **Where:** `HomeWall`, `Library`
- **Now:** Home has a second, weaker list, and doesn't remember that you chose it.
- **Why it's a problem:** Two places for one job.
- **Change:** Home's list button opens the Library. With reduced motion, Home keeps a still wall.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 8, 33

**G4. The Library slides sideways on phones** · High · *Seen*
- **Where:** `Library.svelte`
- **Now:** The page moved 500 px sideways. Hidden text in the "On the go" strip stretches it.
- **Why it's a problem:** It feels broken.
- **Change:** Contain the strip, and show at most ten with "See all".
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 5

**G5. Words change by place** · Medium · *Read*
- **Where:** Throughout
- **Now:** Literature or Book, Films or Movie, Genre or Category, Collection or Group, and several meanings of "shelf".
- **Why it's a problem:** Each name looks like a new idea.
- **Change:** One word list, used in the app and its documents.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 6


### H. Shelf, collections and universes

**H1. The shelf starts too low** · High · *Seen*
- **Where:** `Shelf.svelte`
- **Now:** The first object is 1,136 px down on an 812 px phone, and 626 of 800 on a desktop.
- **Why it's a problem:** The best part is hidden by its controls.
- **Change:** One slim row. Totals move to Year, and missing details become a small count.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 28

**H2. Three ideas for "belongs together"** · High · *Read*
- **Where:** `Collections`, `GroupView`, `Universes`, `Connections`
- **Now:** Each is made in a different way and place. Some documents also say Group.
- **Why it's a problem:** You must know the design to choose.
- **Change:** One page with two kinds: **Yours** (you choose) and **Stories** (from links). A stack is simply how either looks.
- **Saved data changes:** No
- **Care for existing libraries:** All names, covers and links stay
- **PR:** 30

**H3. Links don't suggest stacks** · Medium · *Read*
- **Where:** `Universes`, `Connections`
- **Now:** You press "Make a collection" yourself.
- **Why it's a problem:** Manual work the app could offer to do.
- **Change:** Offer a stack when things are linked: yes, no, or not again.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 31

**H4. One collection each** · Medium · *Read*
- **Where:** `db.ts`
- **Now:** Adding to a second collection takes it out of the first.
- **Why it's a problem:** A surprise, and it rules out something like "Favourites" across shelves.
- **Change:** See your decisions in the roadmap.
- **Saved data changes:** Only if this changes
- **Care for existing libraries:** Existing membership is kept
- **PR:** 30

**H5. Touch can't reach the menu** · High · *Read*
- **Where:** `Shelf.svelte`
- **Now:** Holding starts a drag, so the right-click menu doesn't appear. It also only makes collections.
- **Why it's a problem:** Phone users miss actions.
- **Change:** A visible ⋯ with status, edit, put together, move and delete.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 29

**H6. Arranging is confusing** · Medium · *Read*
- **Where:** `Shelf.svelte`, `decor/`
- **Now:** Your own layout needs a choice in a dropdown first. Layouts can be saved and deleted, but I found no "put back as it was".
- **Why it's a problem:** People fear spoiling it.
- **Change:** One Arrange mode for order, size and decorations, with a way back to the default and Undo. Outside it nothing moves.
- **Saved data changes:** No
- **Care for existing libraries:** Existing layouts are kept
- **PR:** 28

**H7. Objects differ between screens** · Low · *Read*
- **Where:** `MediaObject.svelte`, `FindPanel.svelte`
- **Now:** Manga is drawn as a plain book in search results.
- **Why it's a problem:** Breaks the idea of one object.
- **Change:** The same object everywhere.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 15, 24


### I. Home, Energy and opening

**I1. Energy runs while covered** · Medium · *Read*
- **Where:** `Energy.svelte`
- **Now:** It stops when the app is hidden, but not when the ball or a sheet covers it.
- **Why it's a problem:** It uses battery for nothing.
- **Change:** Rest when covered or off screen, and measure on a phone.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 33

**I2. The opening plays on each launch at Home** · Medium · *Read*
- **Where:** `opening.ts`, `App.svelte`
- **Now:** About 9 seconds the first time, then about 5. It can be skipped.
- **Why it's a problem:** A daily user waits or skips every day.
- **Change:** Full once, then at most once a day, with the library ready behind it. The design stays.
- **Saved data changes:** No
- **Care for existing libraries:** Needs your decision
- **PR:** 35

**I3. The wall doesn't explain itself** · Low · *Seen*
- **Where:** `HomeWall.svelte`
- **Now:** About 60 controls on the first phone screen, with no hint about scrolling or the corner ball.
- **Why it's a problem:** New people don't know what to do.
- **Change:** A one-time hint, a calmer edge, and a proper loading state.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 33


### J. Details and AI

**J1. Missing details in four places** · High · *Read*
- **Where:** `MissingDetails`, `MissingReview`, `AIFill`, Shelf notice
- **Now:** "Fix it" on the Shelf jumps to Settings.
- **Why it's a problem:** You can't see the whole job.
- **Change:** One Review page.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 36

**J2. Suggestions arrive ticked and can't be corrected** · High · *Read*
- **Where:** `AIFill.svelte`
- **Now:** All are approved at first, with no reason shown.
- **Why it's a problem:** Easy to save a wrong guess.
- **Change:** Show the value now, the suggestion and its source, with Approve, Edit and Ignore. Approving many at once is a choice. No made-up certainty.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 36

**J3. Ignoring isn't remembered well** · Medium · *Read*
- **Where:** `missingIgnore.svelte.ts`
- **Now:** You can ignore a kind of detail or a whole item, but not one suggestion, and only on this device.
- **Why it's a problem:** Another device asks again.
- **Change:** Remember each refused suggestion in the library.
- **Saved data changes:** Yes, small
- **Care for existing libraries:** The old list is copied across
- **PR:** 26, 36

**J4. No check for doubles or mistakes** · Medium · *Read*
- **Where:** `meta.ts`
- **Now:** Doubles are caught only while adding.
- **Why it's a problem:** Old doubles stay for good.
- **Change:** Review also shows possible doubles and details that disagree. Joining is your choice, with Undo.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 37


### K. Data, accounts and settings

**K1. Sync doesn't show what is waiting** · High · *Read*
- **Where:** `AccountSettings.svelte`
- **Now:** It shows the last sync and the number online, but not the number here or what hasn't been sent.
- **Why it's a problem:** You saw 531 finished on your laptop and 52 on your phone, and nothing explained it.
- **Change:** For example "531 here, 52 online, 479 waiting", with the reason and one button.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 38

**K2. Three cards for one subject** · Medium · *Seen*
- **Where:** `DataSettings`, `AccountSettings`, `SyncSettings`
- **Now:** Backup, account and file sync are explained apart.
- **Why it's a problem:** Hard to know what keeps you safe.
- **Change:** One "Your data" page: where it is, what keeps it in step, back up, and bring it to another device.
- **Saved data changes:** No
- **Care for existing libraries:** Both kinds of sync stay
- **PR:** 38

**K3. Settings is one long page** · Medium · *Seen*
- **Where:** `Settings.svelte`
- **Now:** Nine sections, about 5,100 px tall on a phone.
- **Why it's a problem:** You have to hunt.
- **Change:** Look, Your data, Search and AI, About. No new settings.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 39


### L. Phone app, checked separately

**L1. It needs your computer switched on** · High · *Read*
- **Where:** `mobile/app.json`
- **Now:** It opens an address on your home Wi-Fi.
- **Why it's a problem:** You can't rely on it away from home.
- **Change:** Point it at a hosted copy.
- **Saved data changes:** No
- **Care for existing libraries:** Data belongs to each address, so moving means signing in or restoring a backup
- **PR:** 40

**L2. Its library can differ from Safari's** · High · *Seen in your screenshots*
- **Where:** `mobile/App.tsx`
- **Now:** The app and the browser each keep their own storage.
- **Why it's a problem:** It looks like lost data.
- **Change:** Say so at first launch, and offer sign-in or a backup.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 38, 40

**L3. Android's Back isn't handled** · Medium · *Read*
- **Where:** `mobile/App.tsx`
- **Now:** Nothing connects it to the page.
- **Why it's a problem:** It may leave the app instead.
- **Change:** Go back a page first.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 40

**L4. Other differences from the web** · Medium · *Read*
- **Where:** `mobile/`
- **Now:** The status bar always has dark text, even in the dark theme. File sync needs a browser feature that isn't available there. Saving a backup file is untested.
- **Why it's a problem:** Surprises.
- **Change:** Fix the bar, hide what can't work, and test backup and restore.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 40


### M. Speed, looks and access

**M1. Everything is drawn at once** · High · *Seen*
- **Where:** `Library`, `Shelf`
- **Now:** 13,642 page elements in the Library and 5,141 on the Shelf with 520 items.
- **Why it's a problem:** It gets slower with every item.
- **Change:** Draw what is near the screen, and use small cover copies in lists.
- **Saved data changes:** Local copies only
- **Care for existing libraries:** None needed
- **PR:** 32

**M2. Heavy parts load up front** · Medium · *Read*
- **Where:** `App.svelte`
- **Now:** Only accounts and the test import load when needed.
- **Why it's a problem:** A slower first start.
- **Change:** Load notebook, Year, decorating and the opening when first used.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 32

**M3. Looks have drifted** · Medium · *Read*
- **Where:** Styles
- **Now:** 68 different text sizes, with 6 defined. Pill corners are written two ways. Layers are numbered by hand. Emoji serve as icons.
- **Why it's a problem:** Screens feel related rather than the same.
- **Change:** A short design guide, shared pieces and one drawn icon set. The look stays.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 9

**M4. Access is good and needs keeping** · Low · *Read*
- **Where:** Browser tests
- **Now:** Automated checks, reduced motion and keyboard ways to drag exist. Screen reader use wasn't tested.
- **Why it's a problem:** Redesigns often break this.
- **Change:** Check in every PR, with a full pass at the end.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 42


### N. For whoever builds it

**N1. Three files do too much** · High · *Read*
- **Where:** `Shelf.svelte` (1,956 lines), `ItemFields.svelte` (1,267), `App.svelte` (779)
- **Now:** Filters, dragging, menus and decorating sit together, as do screens and sync timers.
- **Why it's a problem:** Small changes risk unrelated breakage.
- **Change:** Split by job, with no visible change.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 8, 16, 27

**N2. The same rule written several times** · High · *Read*
- **Where:** Filters, type names, stored preferences
- **Now:** Each screen has its own version. E5 and C1 come from this.
- **Why it's a problem:** Fixes reach some screens only.
- **Change:** One home each for types, statuses, genres, filters and preferences.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 6, 7, 9, 11

**N3. Two title lookups** · Medium · *Read*
- **Where:** `lookup.ts`, `search/`
- **Now:** Edit uses the old one and Add the new one.
- **Why it's a problem:** Different results for one title.
- **Change:** Keep the new one.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 15

**N4. Code that looks unused** · Low · *Read*
- **Where:** `missing.ts`, `genres.ts`, `insights.ts`
- **Now:** `dismissNotice`, `noticeDismissedAt`, `suggestGenres` and `typeLabel` have no other use that I found.
- **Why it's a problem:** Noise.
- **Change:** Confirm, then remove.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 10

**N5. Documents are behind** · Medium · *Read*
- **Where:** README, ROADMAP, `docs/`
- **Now:** They leave out fan fiction as a type, anime, manga and a second outside package, and say Group. There is no architecture guide.
- **Why it's a problem:** The questions in your brief (where does it belong, who owns it, could it break data) have no written answer.
- **Change:** Four new documents that answer those questions, and corrected old ones.
- **Saved data changes:** No
- **Care for existing libraries:** None needed
- **PR:** 10

## What happens to each feature

| Keep and improve | Simplify or bring together | Remove or leave for later |
|---|---|---|
| Wall, Energy, eclipse | Four filters → one | Home's plain list (the Library replaces it) |
| Filter ball, plus a plain way to filter | Genre + Category → one picker with subgenres | Old title lookup |
| Opening, played less often | Collections + universes → one page | Totals on the Shelf (moved to Year) |
| Objects, with real formats and volumes | Missing details + databases + AI → Review | Test import inside `App.svelte` (moved out) |
| Shelf, decorations, own layout | Backup + account + file sync → Your data | Colour choice while adding a genre (moved to editing it) |
| Pile, notebook, Year, episodes | Five status buttons → next step and a menu | Automatic collections beyond suggestions |
| Related titles, import, export, Recently deleted | Nine settings sections → four | New AI features before Review exists |
