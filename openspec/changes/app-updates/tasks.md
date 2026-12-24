# Tasks

Names between quotes are requirements or scenarios in `specs/app-updates/spec.md`. A task is ticked only when its Verify line passes. Group 1 is a throwaway proof: its code is not merged. Tasks marked **Owner** need the owner's Mac, login keychain or GitHub account. An agent leaves them open.

Safety for every agent task: never touch `/Applications/cairn.app`, the owner's login keychain or a real GitHub release. Tests use a fake feed on `http://127.0.0.1` and temporary keychains only.

## 1. Prove the two risky steps

The riskiest part comes first. If 1.1 or 1.2 shows a question from macOS, stop and ask the owner before group 2.

- [x] 1.1 Build a throwaway ad hoc app `cairn-update-proof.app` with versions 1, 2 and 3. Put version 1 in `/Applications` and open it with `open`. The app itself downloads the zip of the next version from `127.0.0.1`, unpacks it with `ditto -x -k`, and starts a detached script that waits for its PID, swaps the bundle and opens the new one. Do two swaps: 1 → 2 → 3. Remove the test app afterwards.
  - Verify: version 3 runs from `/Applications`, each `mv` in the script log ended with 0, `xattr` shows no `com.apple.quarantine` on the downloads, and the TCC log has no App Management entry. Write down exactly whether any dialog appeared. A hang over 30 seconds counts as a dialog.
  - Proof: both swaps ended with 0 for every `mv`, version 3 ran after two seconds, only `com.apple.provenance` and no quarantine, no App Management request in the TCC log, and no dialog. The test app is removed.
- [x] 1.2 Create a temporary keychain and delete it afterwards. Add an item with `security -i`, the command on standard input. Then let two ad hoc builds that differ read it with `security find-generic-password -w`, each starting `security` itself.
  - Verify: both builds read the key, no call waits for a dialog, `ps` never shows the key, and `security list-keychains` is the same before and after.
  - Proof: both builds read the key at once, `ps` showed only `/usr/bin/security -i`, a failing read ends with 44 but a failing add can end with 0 (so cairn reads back), and the search list did not change.
- [x] 1.3 Write the results of 1.1 and 1.2 in `design.md`, decisions 3 and 5, and remove "Not verified yet" where it is proved.
  - Verify: `openspec validate --all --strict` passes. If a dialog appeared, stop and ask the owner.

## 2. The login key in the keychain

- [x] 2.1 Add `src/main/keychain.ts`: store and read one key with `/usr/bin/security`, with the key on standard input, and an optional keychain path for tests.
  - Verify: tests beside it on macOS, on a temporary keychain only, cover write, read back, update and a missing item. `npm run test:rules` passes.
  - Proof: `src/main/keychain.test.ts`, three tests on a temporary keychain with the real tool, which make no dialog.
- [x] 2.2 Let `src/main/vault.ts` encrypt the login file with that key on macOS, and move an old `safeStorage` login once. Other systems keep `safeStorage`.
  - Verify: tests beside it cover "Keychain through security", "Migration from safeStorage", "Old login cannot be read" and "Keychain not available".
  - Proof: seven tests with a fake keychain in `src/main/keychain.test.ts`. The README says where the key is and who can read it.
- [x] 2.3 Give the window tests a temporary keychain per data folder through `CAIRN_KEYCHAIN`, which main accepts only together with `CAIRN_USER_DATA`. A test run without it on macOS stops.
  - Verify: `tests/login.spec.ts` passes with tests for "Migration from safeStorage" and "Old login cannot be read", and no test touches the login keychain. On macOS "Keychain not available" stays in `src/main/keychain.test.ts`, because a missing keychain makes macOS show a dialog (design decision 5).
  - Proof: `tests/login.spec.ts` passes, 5 tests and 1 skipped on macOS. `tests/no-dialog.cjs` stops a test without `CAIRN_KEYCHAIN`, and the keychain search list was the same before and after the run.
- [x] 2.4 Check in the running app: sign in, restart, and see the review list.
  - Verify: the window test shows "Signed in to gitlab.com" after the restart, with a screenshot, and the data folder holds no token.
  - Proof: "sign in from the start screen, restart, and sign out" and "the old login moves to the keychain once" pass, with `moved-login.png` in the evidence folder; the token check reads every file of the data folder.

## 3. The updater

- [x] 3.1 Add the rules in `src/shared/updates.ts`: compare versions, read the feed, check that the zip belongs to the same releases, the text of the quiet line, and when to check.
  - Verify: tests beside it cover one minute after start, every six hours, a manual check, offline, a lower version, a broken feed and a zip from elsewhere.
  - Proof: `src/shared/updates.test.ts`, 10 tests.
- [x] 3.2 Let `scripts/mac-app.mjs` write `updateFeed` into the `package.json` inside the app, only when `CAIRN_UPDATE_FEED` is set. Add `scripts/release-feed.mjs`: zip the app with `ditto -c -k --keepParent` and write the feed.
  - Verify: a test beside the script checks the feed against design decision 4, and that the zip unpacks with `ditto -x -k` into an app that passes `codesign --verify --deep --strict`.
  - Proof: `src/main/release-feed.test.ts` (the test folder of vitest), 2 tests on a tiny invented app. The real `npm run mac` build with `CAIRN_UPDATE_FEED` gave a feed of 124944739 bytes, and its zip unpacked into an app that passed the strict check. Without the variable the `package.json` has no `updateFeed`.
- [x] 3.3 Add `src/main/updates.ts`: check, download with `net.fetch` in its own session, check size and SHA-256, unpack, check the signature, identifier and version. Only with `updateFeed`, and only from `/Applications`. Tests may give a feed and a target only on `127.0.0.1` with `CAIRN_USER_DATA`.
  - Verify: `npm run types` passes, and window tests cover "Newer version exists", "Already the newest", "Feed missing or broken", "Wrong checksum", "Damaged or other app", "Not in Applications" and "Build from a checkout".
  - Proof: `src/main/updates.ts`. `npm run types` passes, and `tests/app-updates.spec.ts` covers these scenarios plus "No connection", "Download stops halfway" and "Cannot write to Applications" (12 tests pass).
- [x] 3.4 Swap the app when cairn quits, and open it again after "Restart now", with a detached script that puts the old app back on a failure.
  - Verify: a window test types a comment, clicks "Restart now", sees the test app swapped and the open command given, starts cairn again and finds the comment ("Restart now", "Next start"). Another test makes the swap fail and finds the old app in place ("Swap fails").
  - Proof: "Restart now", "Next start" and "Swap fails" (both when the old app cannot move and when the new one cannot take its place, so the old one is put back) in `tests/app-updates.spec.ts` pass. Playwright's close fires `will-quit`, so a normal quit swaps too. The swap leaves no `cairn.app.old` and no quarantine mark.
- [x] 3.5 Give preload the calls for the state, its changes, "Restart now" and the release page. Show the quiet line in the window, and add "Check for Updates…" to the app menu.
  - Verify: `tests/app-updates.spec.ts` goes through "Version ready", "Up to date" and "Could not check", checks that no dialog opens, the focus stays and the review does not move, and that the requests hold no token or cookie ("What leaves the computer").
  - Proof: `tests/app-updates.spec.ts` passes. `tests/no-dialog.cjs` now stops the test on any dialog, notification or Dock bounce.
- [x] 3.6 Add the journeys to the [feature map](../../../.agents/skills/verify-cairn/features/README.md) and the update section to the README.
  - Verify: `./check --quick` passes, including the links check.
  - Proof: three rows and `features/updates.md`, the "Updates" section in the README, and `./check --quick` passed (links, openspec, types, 462 rule tests).
- [x] 3.7 Check in the running app: the quiet line with "Restart now" over an open review.
  - Verify: a screenshot in the evidence folder shows the line in a corner, and the review text beside it is not covered.
  - Proof: `.verify/evidence/22bb3351-d937-4e0c-b7bb-e23e3ac81b9b/app-updates-Own-updater-re-f2df7-e-typed-text-is-still-there/update-ready.png` of the test "Restart now", checked with verify-cairn: the line sits in the lower left corner over the file list, and the open comment field beside it stays free and keeps the focus. The evidence folder is local, not committed.

## 4. The release workflow

- [x] 4.1 Add `.github/workflows/release.yml` as in design decision 9, with `contents: write` only there and no secret. The tag check is one line in the workflow.
  - Verify: the tag line refuses `v0.2.1` when `package.json` says `0.1.0` with a clear message, and accepts the matching tag ("Tag and version differ"). The workflow names no secret ("No certificate").
  - Proof: `.github/workflows/release.yml`. The tag line, run in bash here, refused `v0.2.1` with "Tag and version differ" and accepted `v0.1.0`. `src/main/release-feed.test.ts` checks that the workflow names no secret and only its publish job may write, without code of the repository. Not run on GitHub: no tag or release was made.
- [x] 4.2 Write the first install in the README: download, move the app to `/Applications` before the first open, open it, and allow it once in System Settings, Privacy & Security. Say that only the app in `/Applications` gets updates.
  - Verify: `./check --quick` passes.
  - Proof: "First install" in the README. The words of the macOS dialog are not checked on this Mac: task 4.4 checks them.
- [ ] 4.3 **Owner.** Bump `package.json` to `0.2.0` in a pull request, merge it, and push the tag `v0.2.0`.
  - Verify: the release has the zip and the feed ("Tag of a new version"), and `curl -sIL https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-darwin-arm64.json` ends in `200`.
- [ ] 4.4 **Owner.** Install `0.2.0` from the release page in the browser, move it to `/Applications`, allow it once, and open it ("First download"). The old login moves by itself.
  - Verify: "About cairn" shows `0.2.0`, the recent list still holds the owner's reviews, and the owner is signed in. Write down every question macOS asked. The README steps match what macOS showed.

## 5. A real update

- [ ] 5.0 Let two Macs of GitHub do a real update after every release and in every rehearsal: `scripts/real-update.mjs` puts an old cairn in `/Applications`, waits for the download from GitHub, quits it, and opens the new one.
  - Verify: the job "Real update" passes for Apple silicon and Intel against a published release. It does not cover the login, or questions that macOS shows only to a person: 5.1 does.
- [ ] 5.1 **Owner.** Publish `0.2.1`. Leave `0.2.0` open until the quiet line appears, then quit and open cairn ("Next start", "No question from macOS", "No prompt after update").
  - Verify: "About cairn" shows `0.2.1`, the owner is still signed in, pending comments are still there, and macOS asked nothing: no keychain question and no App Management question.
- [ ] 5.2 **Owner.** With `0.2.1` open, turn off Wi-Fi and choose "Check for Updates…" ("No connection", "Could not check").
  - Verify: the quiet line says that cairn could not look for updates, its link opens the release page in the browser, and no dialog appears.

## Workflow follow-up

- Archive the change after the owner has seen 5.1 on his own Mac.
- Later work: an Ed25519 signature on the feed, signed on the owner's Mac, when other people install cairn.
