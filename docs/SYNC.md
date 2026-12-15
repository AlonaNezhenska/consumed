# Sync across devices (M10)

consumed stays local-first: your library lives in IndexedDB on each device, and syncing is completely optional.

## File sync (no account, no server)

Open **Settings → Sync across devices** to connect a single `consumed-sync.json` file stored in a folder you already sync between devices (OneDrive, iCloud Drive, Dropbox, or Google Drive).

### How it works

1. **Direct file sync (Chrome, Edge):** uses the browser's File System Access API. Pick or create `consumed-sync.json` once; the file handle is saved locally in IndexedDB. Tap **Sync now** anytime, or turn on **Auto-sync when I make changes**.
2. **Manual file sync (Safari, Firefox, iOS):** pick `consumed-sync.json` from iCloud Drive or OneDrive, review the merge summary, and save the merged file back.

### Conflict resolution & safety

- **Untrusted input:** every sync file is size-limited (100 MB), schema-checked, allowlist-filtered, and re-validated item by item before anything is written to IndexedDB.
- **Last-write-wins per item:** items are matched by `id` (or by `type + title + dateFinished` if added separately on two devices). Whichever copy has the newer `updatedAt` timestamp wins.
- **Deletes sync too:** soft-deleted items (items in Recently deleted for 30 days) are included with their `deletedAt` timestamp so deleting an item on one device removes it on the other instead of bringing it back.
- **Joined copies keep their links:** when the same thing was added on two devices, links and collections that pointed at either copy point at the one that stays.
- **Collections, your own genres and universe names** are in the file too.
- **No lock-in:** the sync file is standard consumed JSON, compatible with normal JSON backups.

## If a hosted sync backend is ever added later

File sync covers most personal multi-device use without running a server. If a hosted backend is ever built in the future, it must follow these non-negotiable rules from [ROADMAP.md](../ROADMAP.md):

- **Authentication:** use a mature provider with passkeys or Sign in with Apple / Google. Never build a custom password login.
- **Authorization:** enforce server-side ownership checks on every request, deny by default, and return only the signed-in user's items.
- **Transport & storage:** parameterized queries only, HTTPS with HSTS, `Secure` + `HttpOnly` + `SameSite` session cookies, secrets in environment variables or a vault, and no personal titles/notes in server logs.
- **End-to-end encryption:** encrypt item payloads client-side (e.g. Web Crypto AES-GCM with a user-held recovery key) so the server only stores opaque ciphertext.
