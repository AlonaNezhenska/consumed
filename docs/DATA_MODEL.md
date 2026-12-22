# Data model

Code: [src/lib/model.ts](../src/lib/model.ts) (types and validation) and [src/lib/db.ts](../src/lib/db.ts) (storage).

## Item

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string (UUID) | yes | Generated with `crypto.randomUUID()` |
| `type` | enum | yes | `book`, `movie`, `series`, `podcast`, `article`, `game`, `album`, `course`, `other` |
| `title` | string | yes | Trimmed, 1–200 characters |
| `creator` | string | no | Author, director, host. Up to 200 characters |
| `status` | enum | yes | `finished` (default), `in_progress`, `abandoned`, `want`, `revisiting` (finished before and going through it again: counts as finished and as in progress) |
| `dateFinished` | `YYYY-MM-DD` | yes | Defaults to today. A plain calendar date, so no time-zone shifts. Future dates are allowed with a warning |
| `rating` | integer 1–5 | no | |
| `note` | string | no | Up to 5000 characters |
| `genre` | string | no | Up to 40 characters. One name: a genre (`Science fiction`) or a subgenre (`Cyberpunk`). Which genre a subgenre belongs to is looked up in `genres.ts`, never stored, so old libraries, backups and older copies of the app need no change |
| `tags` | string[] | yes (may be empty) | Not shown any more, but kept and searched. `manga` on a book, and `anime` on a film or series, are how those two types are stored. | Trimmed, each up to 40 characters, at most 20, duplicates removed ignoring case |
| `cover` | Blob | no | Stored locally. Never a remote URL |
| `meta` | object | no | From search: `source` (database and id), `also` (other databases' ids), `identifiers` (ISBN, DOI, IMDb, Wikidata…), `description`, `released`, `subcategory`, `altTitles`, `publisher`, `genres`, `original` (title and creator as found, kept through edits) and `dismissed` (related titles you turned down). Used to spot duplicates. See `src/lib/meta.ts` |
| `animated` | boolean | no | Films and series: animated (cartoon, anime, stop-motion). A format, not a genre. Before schema 4, "Animation" was a genre; old items, backups and sync files are moved to this mark, keeping the source's real genre when it gives one |
| `moods` | string[] | no | Up to 5 from a fixed list (`cozy`, `funny`, `dark`, … see `MOODS` in model.ts). Unknown ones are dropped |
| `seasons` | `{n, name?, episodes, watched[]}[]` | no | Series and podcasts only. `n` 0 is specials; `watched` lists episode numbers seen. `episodes` on the item follows the number ticked |
| `links` | `{to, kind}[]` | no | Links to other items: `part_of`, `has_part`, `sequel`, `prequel`, `adaptation_of`, `adapted_as`, `spinoff`, `same_universe`, `related`. Written on both items, the other side inverted (a season is `part_of` its show; the show `has_part` the season). Items are never merged |
| `createdAt` | number (ms) | yes | Set once |
| `updatedAt` | number (ms) | yes | Set on every change |
| `deletedAt` | number (ms) | no | Present while the item is in Recently deleted |

## Validation rules

- **Allowlist, not cleanup.** Values outside the expected shape are rejected, never silently fixed.
- **Validated twice.** The form validates for quick feedback, and the storage layer (`addItem`, `updateItem`) validates again, so nothing invalid can be saved from any path (form, import, share target).
- **Fixed error messages.** Errors are plain sentences like "Add a title." They never include what the user typed.
- **Rendering.** Stored text is raw. It is only ever displayed as text (Svelte `{value}`, `textContent`), never as HTML.

## Schema versions and migrations

`SCHEMA_VERSION` in `model.ts` matches the latest Dexie version in `db.ts`.

To change the schema:

1. Add a new `this.version(n).stores({...}).upgrade(tx => ...)` in `db.ts`. Never edit an existing version.
2. Bump `SCHEMA_VERSION`.
3. Add a test that opens a database at the old version, migrates it, and checks the data.

Exports (M4) include `schemaVersion`, so imports from older versions can be migrated too.

## Indexes

`id` (primary key), `type`, `status`, `dateFinished`, `updatedAt`, `deletedAt`, and `*tags` (multi-entry, so filtering by tag is fast). Free text and blobs are not indexed.

## Genres, subgenres and your own

`genres.ts` holds the built-in genres, the subgenres of each, other spellings (`sci-fi`) and the colours. A subgenre's colour is a shade of its genre's. Your own genres (`{ name, color, parent? }`) are kept in the browser's storage; with a `parent` they act as a subgenre of it.

Your own genres and the names you gave universes travel in backups and sync as `shared` (`{ at, genres, universeNames, notebooks }`, see `shared.ts`). `notebooks` holds each notebook's cover, layout and paper for new pages by item id (`notebook/settings.ts`), each with its own `at`, so the newest wins per notebook. They are not fields on the item because older copies of the app refuse an item with a field they don't know, but skip unknown parts of `shared`. Online they are one extra row in `groups`, `consumed-shared`, which also carries the `schemaVersion`: a copy of the app older than that stops syncing and asks to be updated.

## Types on screen

`KINDS` in `model.ts` is what people pick: every stored `type`, plus Manga and Anime. `kindOf(item)` reads it, `setKind(draft, kind)` in `draft.ts` writes it.

## Groups

On screen these are **collections**; only the code says groups.

Things that stand together on the shelf as one stack, like *Adventure Time*, *Distant Lands* and *Fionna and Cake*. Stored in their own table (`groups`, since schema 3) and carried in backups and sync files. See `src/lib/groups.ts`. On genre shelves one group can stand as several stacks, one per genre its finished members have; nothing extra is stored for that (`standStacks`).

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | yes | |
| `name` | string | yes | 1–120 characters |
| `itemIds` | string[] | yes | Members in the order shown, at most 500. An item is in at most one group: adding it to one takes it out of another |
| `cover` | Blob | no | The group's own image (JPEG, PNG or WebP, up to 2 MB) |
| `coverFrom` | string | no | Or a member whose cover to use; otherwise the first member's |
| `createdAt`, `updatedAt` | number | yes | Sync keeps the newer version of each group |
| `deletedAt` | number | no | Ungrouped. A group left with nothing in it is removed |

Grouping never changes the items themselves, and items are never merged.

