# Tasks

Names between quotes are requirements or scenarios in `specs/app-updates/spec.md`. A task is ticked only when its Verify line passes. Group 1 is a throwaway test: its code is not merged.

## 1. Prove that a self-signed certificate is enough

Owner's decision on 18-12: build groups 2 to 4 first. This proof runs later, with the owner, before the first real release (task 3.3). If 1.2 or 1.5 fails then, only the certificate changes (a Developer ID).

Work on a second macOS user account, or on a Mac that is not the owner's, so the owner's keychain stays untouched. Use a throwaway public repository for the releases.

- [ ] 1.1 Make a self-signed code signing certificate with a validity of 20 years in a temporary keychain. Sign two builds, `0.0.1` and `0.0.2`, with it.
  - Verify: `codesign -d -r- out/cairn.app` shows the same designated requirement for both, with `app.cairn` and the certificate, and no `cdhash`.
- [ ] 1.2 Give `0.0.1` a feed in the throwaway repository and publish it there. Install it the way a user will: download the zip in the browser, unzip it, drag the app to `/Applications` in Finder, open it, and allow it in System Settings, Privacy & Security. Then publish `0.0.2` as described in design decision 4, and wait.
  - Verify: `update-downloaded` fires. After a restart, `0.0.2` runs from `/Applications`. The `latest/download` address of GitHub was followed to the asset. `xattr` shows no quarantine mark on `0.0.2`.
- [ ] 1.3 As a control, open a downloaded `0.0.1` straight from the Downloads folder, without moving it, and wait for `0.0.2`.
  - Verify: write down what happens. macOS may run such an app from a hidden read-only copy, which the updater may not be able to replace. The README of task 3.4 follows from this.
- [ ] 1.4 Publish `0.0.3` signed ad hoc, then `0.0.3` with a wrong `sha256` in the feed.
  - Verify: both give `error`, nothing is installed, and `0.0.2` keeps running. This covers "Another signer" and "Checksum does not match".
- [ ] 1.5 In `0.0.1`, encrypt a test text with `safeStorage` and choose "Always Allow" once. Update to `0.0.2` and decrypt it.
  - Verify: `0.0.2` reads the text, and macOS asks nothing. As a control, two ad hoc builds do ask.
- [ ] 1.6 Then read the same text with plain Electron (`npm start`) on the same data folder, and open the signed build again.
  - Verify: write down whether macOS asks again, in either app. If it does, add one sentence about `npm start` to the README advice of task 3.4.
- [ ] 1.7 Make a second test certificate that is valid for one day. Sign `0.1.0` and `0.1.1` with it, install `0.1.0`, and publish `0.1.1` two days later.
  - Verify: write down whether `0.1.0` still starts, still reads the test text, and still accepts `0.1.1`.
- [ ] 1.8 Write the results of 1.1 to 1.7 in `design.md`, decision 3, and remove "Not verified yet" where it is proved.
  - Verify: if 1.2 or 1.5 failed, stop here and ask the owner about a Developer ID before group 2.
- [ ] 1.9 Check in the running app: take a screenshot of `0.0.2` after the update.
  - Verify: "About cairn" shows `0.0.2`, and no keychain question appeared.

## 2. Signed release builds

- [ ] 2.1 Let `scripts/mac-app.mjs` sign with the identity in `CAIRN_SIGN_IDENTITY`. Without it, sign ad hoc as today.
  - Verify: `npm run test:mac` passes, and `codesign -d -r-` shows `cdhash` without the variable and the certificate with it.
- [ ] 2.2 Let it write `updateFeed` into the `package.json` inside the app, only when `CAIRN_UPDATE_FEED` is set.
  - Verify: a build without the variable has no `updateFeed`. This is the build side of "Local builds never look".
- [ ] 2.3 Add `scripts/release-feed.mjs`: zip the app with `ditto -c -k --keepParent` and write the feed with version, url, `sha256`, `size` and `pub_date`.
  - Verify: a test beside it checks the JSON against design decision 4, and unpacking the zip with `ditto -x -k` keeps `codesign --verify --deep --strict` passing.
- [ ] 2.4 Check in the running app: open a signed build made with the test certificate of group 1, and open a merge request with the fake GitLab.
  - Verify: the page of the merge request shows, and `codesign -d -r-` on that build names the test certificate.

## 3. The release workflow

- [ ] 3.1 Add `.github/workflows/release.yml` as in design decision 7, with `contents: write` only there.
  - Verify: in the throwaway repository, a tag that differs from `package.json` fails with a clear message and publishes nothing ("Tag and version differ"), and a run without secrets names the missing secret ("Certificate is missing").
- [ ] 3.2 The owner makes the real certificate and adds the two secrets to the repository. This is a step for the owner. No agent sees the key.
  - Verify: `gh secret list -R bad33ndj3/cairn` shows both names.
- [ ] 3.3 Bump `package.json` to `0.2.0` in a pull request, merge it, and push the tag `v0.2.0`.
  - Verify: the release has the zip and the feed ("Tag of a new version"), and `curl -sIL https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-darwin-arm64.json` ends in `200`.
- [ ] 3.4 Write the first install in the README: download, move the app to `/Applications` before the first open, open it, and allow it once in System Settings, Privacy & Security. Say that an own build in `/Applications` gets no updates. Use the results of 1.3 and 1.6.
  - Verify: `./check --quick` passes, and the steps match what macOS showed in 3.5.
- [ ] 3.5 Check in the running app: the owner installs `0.2.0` from the release page, allows it once, and signs in ("First download", "First release after an own build").
  - Verify: "About cairn" shows `0.2.0`, the recent list still holds the owner's reviews, and the owner is signed in.

## 4. Updates in the app

- [ ] 4.1 Add the rule for the state and the timing in `src/shared/updates.ts`: idle, checking, downloading, ready, failed, and when to check next.
  - Verify: tests beside it cover one minute after start, every six hours, a manual check, and offline. `npm run test:rules` passes.
- [ ] 4.2 Add `src/main/updates.ts`. It starts `autoUpdater` with `serverType: 'json'` only when `updateFeed` is present, and stays silent on errors unless the user asked.
  - Verify: a window test with `CAIRN_CHECK` records no request to `github.com` ("Build from a checkout"), and `npm run types` passes.
- [ ] 4.3 Before "Restart now" calls `quitAndInstall()`, let main wait until the window has finished its open draft saves (design decision 5).
  - Verify: a window test types a comment, triggers the restart path with a fake updater, and finds the text after the restart ("Restart now").
- [ ] 4.4 Give preload three calls: the state, "Restart now", and "open the release page". Show the quiet line in the window, and add "Check for Updates…" to the app menu.
  - Verify: `tests/app-updates.spec.ts` drives a fake state through "Version ready", "Up to date" and "Could not check", and checks that no dialog opens and the review does not move.
- [ ] 4.5 Add the journeys to the [feature map](../../../.agents/skills/verify-cairn/features/README.md) and the update section to the README.
  - Verify: `./check --quick` passes, including the links check.
- [ ] 4.6 Check in the running app: publish `0.2.1`. Leave `0.2.0` open, quit when the quiet line appears, and open cairn again ("Release to release", "Next start").
  - Verify: "About cairn" shows `0.2.1`, the owner is still signed in, pending comments are still there, and macOS asked nothing.
- [ ] 4.7 Check in the running app: turn off Wi-Fi and choose "Check for Updates…" ("No connection", "Could not check").
  - Verify: the quiet line says that cairn could not look for updates, its link opens the release page in the browser, and no dialog appears.

## Workflow follow-up

- Archive the change after the owner has seen 4.6 on his own Mac.
- If the owner later moves to a Developer ID, open a new change for notarization and the one manual install it costs.
