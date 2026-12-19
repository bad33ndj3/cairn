# Proposal

## Why

Today the owner gets a new cairn by running `npm run mac` and copying `out/cairn.app` to `/Applications` in a terminal. Each new build also has a new ad hoc signature. An ad hoc signature is a signature without a certificate, so it only says "these files were not changed". Because it changes with every build, macOS may ask again for access to the keychain item that holds the key of the stored login. The owner wants new versions to arrive in a simple way: no terminal, no nagging, and the login stays. He wants this without any certificate, not even a self-signed one.

## What Changes

- Releases stay ad hoc signed, like every build today. There is no certificate and no signing secret.
- A version tag on GitHub makes a release by itself. A GitHub Actions job builds the app, zips it and attaches it to a GitHub Release with a small feed file. The feed file says which version is the newest, where its zip is, its size and its checksum.
- cairn gets its own small updater in the main process. Electron's built-in updater cannot be used: it refuses every ad hoc build (see design decision 1).
  - A release build that runs from `/Applications` looks for a new version in the background.
  - It downloads the zip into its own data folder and checks the size and checksum from the feed.
  - It unpacks the zip and checks that the new app is intact.
  - When the user quits cairn, the new app takes the place of the old one in `/Applications`. With "Restart now" cairn also opens again.
- A small line in the window says that a new version is ready, with "Restart now" for those who want it at once.
- The app menu gets "Check for Updates…". It shows the result in the same quiet line.
- When an update cannot be checked or installed, cairn says nothing until the user asks. Then it shows one link to the release page.
- The key of the stored login moves from Electron's `safeStorage` to the login keychain, through the `security` tool of macOS. The login itself stays an encrypted file. An existing login moves once, by itself. After that, an update does not make macOS ask about the keychain.
- A build made with `npm run mac` or `npm start` never looks for updates.
- The README says how to install cairn the first time, and what macOS asks once.

This change is ready when all of these are true:

1. The owner installs a release once from GitHub, with no terminal.
2. Pushing the tag of the next version makes a GitHub Release with the zip and the feed file. Nobody runs a command on a Mac for it.
3. Within one check interval, the installed app downloads that version. No dialog, notification or Dock bounce appears.
4. After the owner quits and opens cairn, the new version runs. The owner is still signed in, and macOS asked nothing: no keychain question and no question about managing apps.
5. A build made with `npm run mac` makes no request for updates. A test shows this.

Not in this change:

- Any certificate: an Apple Developer ID, notarization, or a self-signed certificate.
- An Ed25519 signature on the feed. The checksum in the feed, read over HTTPS from GitHub, is enough for now (see design decision 6).
- Installing an update while cairn runs.
- A setting to choose between stable and test versions.
- Release notes inside cairn. The link to the release page shows them.
- Intel Macs, Windows and Linux.
- A DMG, a Homebrew cask, or the Mac App Store.
- Going back to an older version.

## Capabilities

### New Capabilities

- `app-updates`: how a release is made, how the installed app finds, checks and installs a new version, how the login key is kept so it survives an update, and what the user sees while that happens.

### Modified Capabilities

None. The `mac-app` change is not archived yet, and what it promises stays true: `npm run mac` still makes an ad hoc signed app for one Mac.

## Impact

- `scripts/mac-app.mjs`: can mark a build as a release build by writing the feed address into the app.
- A new script that zips the app and writes the feed, and a new GitHub Actions workflow for releases. It is the only job that may write to the repository. It needs no secret.
- A new updater module in `src/main`, a small API in preload, a quiet line and a menu item in the screens.
- `src/main/vault.ts`: the key of the login file lives in the login keychain through `/usr/bin/security`. On other systems `safeStorage` stays.
- The update check talks to `github.com` only. It sends no login and no data of GitLab.
- No new npm dependency. The updater uses Electron's `net.fetch` and the tools of macOS: `ditto`, `codesign` and `security`.
- The owner installs the first release by hand once. The app in `/Applications` today has no feed, so it cannot update itself.

## Decisions

The owner approved the first three on 18 December, and changed the plan the same day to the version below.

- **No certificate at all, not even self-signed.** Builds stay ad hoc signed. The cost: macOS blocks the first install once, and the user allows it in System Settings. Updates that cairn writes itself carry no quarantine mark, so macOS does not ask again (design decision 3).
- **An own small updater, not Electron's updater or electron-updater.** Both use Squirrel.Mac, which refuses ad hoc updates.
- **The login key goes to the login keychain through `/usr/bin/security`,** as GitHub CLI does. The trade-off: any process of the same user can read that key without a question (design decision 5).
- **Only releases live in `/Applications`.** Use `npm start` for work on cairn. The updater only replaces an app in `/Applications`.
- **cairn looks for updates by itself, every six hours,** without showing anything until a version is ready. Otherwise the owner forgets to look, and security fixes of Electron arrive late.

## Open questions

- Does macOS let an ad hoc app replace its own bundle in `/Applications` without a question about "App Management"? Advice: prove it first with a throwaway app, before any other code (task group 1). If macOS asks, stop and choose between asking once and a Developer ID.
- Should the new version open after every quit, or only after "Restart now"? Advice: only after "Restart now". A quit means the user wants cairn closed.
- Should the feed get an Ed25519 signature later? Advice: only when someone else than the owner installs cairn, and then sign on the owner's Mac, not in CI.
