# consumed on your phone, without a computer

Two things are published to your Expo account, both free:

1. **The app itself**, at a permanent web address (Expo Hosting). It also opens in any browser.
2. **The Expo Go app**, a thin shell that shows that address full screen (Expo Update).

Your library is in neither: it's in your account online (see [ACCOUNTS.md](ACCOUNTS.md)) and on your device.

## Publishing a new version

```bash
cd hosting
npm install            # the first time
npm run build          # builds, and stops if a key or a private file got in
npx eas-cli deploy --prod --environment production --no-source-maps
```

The phone shows the new version the next time it opens. Only a change inside `mobile/` needs the shell published again:

```bash
cd mobile
npx eas-cli update --channel preview --environment production --message "What changed"
```

## Search and Gemma

Keys for the search sources and Gemma are kept in the project's environment on Expo, never in the app. From the `hosting` folder:

```bash
npx eas-cli env:push production --path ../.env
```

Then deploy again. Without them the keyless sources still work. On the web address Gemma answers only people who are signed in.

## Good to know

- An iPhone needs the internet to open the app in Expo Go. Changes made while it's open and offline are kept and sent when you're back.
- Files can't be saved from inside Expo Go: use **Backups by date**, or export in a browser.
