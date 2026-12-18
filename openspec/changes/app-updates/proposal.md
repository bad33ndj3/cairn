# Proposal

## Why

Today the owner gets a new cairn by running `npm run mac` and copying `out/cairn.app` to `/Applications` in a terminal. Each new build also has a new ad hoc signature. An ad hoc signature is a signature without a certificate, so it only says "these files were not changed". Because it changes with every build, macOS may ask again for access to the keychain item that holds the key of the stored login. The owner wants new versions to arrive in a simple way: no terminal, no nagging, and the login stays.

## What Changes

- Every release is signed with one stable certificate. A certificate is a named identity that signs code. With the same certificate in every build, macOS sees each new build as the same app.
- A version tag on GitHub makes a release by itself. A GitHub Actions job builds the app, signs it, zips it and attaches it to a GitHub Release with a small feed file. The feed file says which version is the newest, where its zip is, and its checksum.
- A release build of cairn looks for a new version in the background. It downloads it quietly. It installs it the next time the user opens cairn. A small line in the window says that a new version is ready, with "Restart now" for those who want it at once.
- The app menu gets "Check for Updates…". It shows the result in the same quiet line.
- When an update cannot be checked or installed, cairn says nothing until the user asks. Then it shows one link to the release page.
- A build made with `npm run mac` stays as it is: ad hoc signed, and it never looks for updates.
- The README says how to install cairn the first time, and what macOS asks once.

This change is ready when all of these are true:

1. The owner installs a release once from GitHub, with no terminal.
2. Pushing the tag of the next version makes a GitHub Release with the zip and the feed file. Nobody runs a command on a Mac for it.
3. Within one check interval, the installed app downloads that version. No dialog, notification or Dock bounce appears.
4. After the next start, the app runs the new version. The user is still signed in, and macOS asked nothing.
5. A build made with `npm run mac` makes no request for updates. A test shows this.

Not in this change:

- An Apple Developer ID certificate and notarization (see Open Questions).
- Installing an update without a restart.
- A setting to choose between stable and test versions.
- Release notes inside cairn. The link to the release page shows them.
- Intel Macs, Windows and Linux.
- A DMG, a Homebrew cask, or the Mac App Store.
- Going back to an older version.

## Capabilities

### New Capabilities

- `app-updates`: how a release is made and signed, how the installed app finds, checks and installs a new version, and what the user sees while that happens.

### Modified Capabilities

None. The `mac-app` change is not archived yet, and what it promises stays true: `npm run mac` still makes an ad hoc signed app for one Mac.

## Impact

- `scripts/mac-app.mjs`: can sign with a named certificate, and can mark a build as a release build.
- A new GitHub Actions workflow for releases. It is the only job that may write to the repository.
- Two GitHub Actions secrets: the certificate with its private key, and its password. No secret is in the repository.
- A new module in `src/main` for updates, a small API in preload, a quiet line and a menu item in the screens.
- The update check talks to `github.com` only. It sends no login and no data of GitLab.
- No new npm dependency. The updater is part of Electron.
- The owner installs the first release by hand once. The app in `/Applications` today is ad hoc signed, so it cannot update itself.

## Open Questions

- Pay for an Apple Developer account (99 USD a year), or use a free self-signed certificate? Advice: start with the free self-signed certificate. It is enough for the owner, if the first tasks show that macOS stops asking about the keychain. Pay when other people install cairn, or when those tasks fail. A Developer ID also removes the warning of macOS at the first install. Moving to another certificate later costs one manual install again.
- Which cairn lives in `/Applications` on the owner's Mac: only releases, or also own builds? Advice: only releases. Use `npm start` for work on cairn. An own build in `/Applications` has another signature, so it cannot update and macOS asks about the keychain again.
- Should cairn look for updates by itself, or only when the user asks? Advice: by itself, every six hours, without showing anything until a version is ready. Otherwise the owner forgets to look, and security fixes of Electron arrive late.
