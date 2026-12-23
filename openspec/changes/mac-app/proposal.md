# Proposal

## Why

Today the user starts cairn with `npm start` in a terminal. That needs a terminal, a checkout and a build, and the app has no place in the Dock. This change lets the user open cairn from the Dock like any other Mac app.

## What Changes

- A command, `npm run mac`, builds `cairn.app` for this Mac (Apple silicon) in a folder that git ignores.
- The app is called cairn and has the cairn logo as its icon.
- One command puts it in `/Applications`.
- The app finds what it needs when Finder starts it with an almost empty `PATH`: sign-in with cairn itself needs no `glab`, and the `glab` route either finds `glab` or says what is wrong.
- Stored reviews and pending comments stay when the user goes from `npm start` to the app.
- Starting cairn again, with the same data folder, brings the open window forward.

This change is ready when the user can build the app with one command, install it with one command, open it from the Dock, open a merge request, and still see the reviews and pending comments of `npm start`. A test that starts the built app with the environment of Finder shows this.

Not in this change:

- Automatic updates.
- A signed and notarized release for other people.
- Windows and Linux.
- A DMG or a zip.
- Putting the app in the Dock. The user does that.

## Capabilities

### New Capabilities

- `mac-app`: building, installing and starting cairn as a Mac app.

### Modified Capabilities

None. What the other specs promise does not change.

## Impact

- One new dependency, `@electron/fuses`, with no dependencies of its own.
- The app is signed ad hoc, so without a certificate. Because of that, macOS may ask once to allow keychain access after each build. See `design.md`.
- A small edit in `src/main/main.ts`: the Dock icon of `npm start`, and the window that comes forward on a second start.

## Open Questions

- Should the app be signed with a stable local certificate, so that macOS asks about the keychain only once? Advice: not now. It needs a certificate in the keychain of the user, and that is a change to the system. See what the prompt costs first.
