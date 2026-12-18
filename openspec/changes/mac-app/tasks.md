# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. The tests are in `tests/mac-app.spec.ts`. Run them with `npm run test:mac`.

## 1. The app starts

- [x] 1.1 Build `out/cairn.app` with the fuses on and an ad hoc signature. Verify "Build" and that `codesign --verify --deep --strict` finds no damage.
- [x] 1.2 Start the built app with the environment of Finder and open a merge request. Verify that the main process loads as a module, that `node:sqlite` works, and that a page of the merge request shows.
- [x] 1.3 Verify "No plain Node.js" with `npx @electron/fuses read --app out/cairn.app`.
- [x] 1.4 Check in the running app: take a screenshot of the start screen and of an open merge request.

## 2. Data and login

- [x] 2.1 Make a review and a pending comment with the Electron of `npm start`, close it, and open the same folder with the built app. Verify "Go from `npm start` to the app".
- [x] 2.2 Run `tests/login.spec.ts` on the built app (`CAIRN_MAC_INSPECT=1 npm run mac`, then `CAIRN_APP=… npx playwright test tests/login.spec.ts`). Verify that sign-in, a restart and sign-out work.
- [ ] 2.3 Open the app on a computer that has a login from `npm start`. Verify "The login cannot be read" with the real keychain.
  - Not tried. It needs the real keychain of the user. What happens, a question from macOS or a new sign-in, is written in `design.md` as expected.

## 3. Finder and glab

- [x] 3.1 Verify "Sign in without glab" and "glab is not there".
- [x] 3.2 Verify "glab in a usual place". On a computer where `glab` is in `/opt/homebrew/bin`, the test uses that one. Otherwise it uses an invented `glab` in `~/.local/bin`.
- [x] 3.3 Check in the running app: take a screenshot of the message when `glab` is missing.

## 4. One copy

- [x] 4.1 Verify "Started again" and "Another data folder" with real processes.
- [ ] 4.2 Verify that the window comes forward on a second start. Verify with a visible window.
  - Not tried. Tests keep windows hidden. The code shows the window and focuses the app only when the window is not hidden.

## 5. Name, icon and install

- [x] 5.1 Make the icon from `assets/icon.svg`, with the simple drawing at 16 pixels. Verify "Small drawing" by looking at 16, 32, 128 and 1024 pixels, and at the icon inside the built app.
- [x] 5.2 Write the commands to build and to install in the README. Verify that they work, apart from `/Applications`.
- [ ] 5.3 Check in the running app: open `cairn.app` from `/Applications` and the Dock.
  - For the user. cairn did not install anything there.
