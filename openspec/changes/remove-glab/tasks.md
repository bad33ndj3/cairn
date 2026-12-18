# Tasks

## 1. Window tests sign in with cairn's own login

This is the riskiest part. `glab` stays in the app until group 2, so each step can be checked on its own.

- [x] 1.1 Move `link` in `tests/fake-gitlab.ts` to `https://gitlab.com/parcels/api/-/merge_requests/12`. Change `start()` in `tests/app.ts` as in design decision 1: one fake OAuth server per fake GitLab for the whole test, `CAIRN_CLIENT_ID` set to the test client, `CAIRN_OAUTH_SERVER` always set to a `127.0.0.1` fake, sign-in through a replaced `shell.openExternal` that refuses any other origin, and an option to stay signed out. Remove `CAIRN_GLAB` and the `glab` check from `doctor()`, and check the loopback server there instead. Verify: `npm run test:app -- tests/login.spec.ts tests/offline.spec.ts tests/return.spec.ts` passes, and the offline restarts still show the stored version, not "not signed in".
  Proof: `npm run test:app -- tests/login.spec.ts tests/offline.spec.ts tests/return.spec.ts` gave 41 passed (1.8 min). Each offline restart reuses the stored login on the same fake OAuth server and shows "You read the version of". `skill.spec.ts` keeps `gitlab.example.com` for `fake-glab.mjs`, and the unit test refs follow the link to gitlab.com.
- [ ] 1.2 Replace each fake 401 fault that stands for an ended login with `oauth.end()` or `oauth.expire()`. Verify: `npm run test:app` passes with `CAIRN_GLAB=/nowhere/glab`, apart from the tests that check `glab` messages (group 2 rewrites those). Note the suite time before and after this group. It may grow by at most 10%.
- [ ] 1.3 Find out whether the packaged app reads a login that `npm start` stored in the same data folder (design decision 2). Run `npm run mac`, sign in with `start()`, then start the packaged app over the Chrome DevTools protocol with the same server and client id. Verify: it shows "Signed in to gitlab.com". If not, switch `tests/mac-app.spec.ts` to the inspect build through `start()` with `CAIRN_APP`, and write down the reason in design.md.
- [ ] 1.4 Check in the running app: run the verify-cairn launch command (`npm run test:app -- tests/offline.spec.ts -g 'design.md line'`). Verify the screenshots show "Signed in to gitlab.com" and the parcel review, and that the fake GitLab saw only GET requests with a Bearer login.

## 2. glab leaves the app

- [ ] 2.1 In `src/main/main.ts`, always build the OAuth client and use its `send` for every request. Refuse any host other than `oauthHost` with the new problem kind `other-server`, before a request goes out. Check the host in `reviews.open` right after reading the link, before the stored data is used. An empty `CAIRN_CLIENT_ID` means the built-in client id. Verify with unit tests: another host gives `other-server`, the fake sender gets no call, and the stored pending comments of that merge request are unchanged.
- [ ] 2.2 Remove `not-installed`, `no-login` and the `Login` value `'glab'` from `src/shared/types.ts`, and their uses in `src/main/gitlab.ts`, `src/main/reviews.ts`, `src/renderer/Start.tsx` and `src/renderer/Review.tsx`. A 401 that reaches `gitlab.ts` becomes `not-allowed`. Verify: `npm run types` passes, and the unit tests in `src/main/reviews.test.ts` and `src/main/look.test.ts` that expected `no-login` now expect `not-allowed` or move to `src/main/oauth.test.ts`.
- [ ] 2.3 Show `other-server` on the start screen like `bad-link`: the message and no "Try again" button. The sign-in section is always shown. Replace the window test "without glab, and without a login" with tests for the scenarios "Link to another server", "Recent merge request on another server", "Pending comments on another server" and "Not signed in" of "Only gitlab.com for now". Change "Login expired: it asks once" in `tests/watch.spec.ts` to end the login with `oauth.end()` and to expect "Sign in with GitLab". Verify: these tests pass, and the fake GitLab log has no request for the other host.
- [ ] 2.4 Move `readAnswer` and its unit test from `src/main/glab.ts` and `src/main/reviews.test.ts` to `src/skill/`. Delete `src/main/glab.ts`. Rebuild the skill script with `npm run build` and commit the result. Verify: `grep -rn glab src/main src/renderer src/shared src/preload` finds nothing, and `npm run test:app -- tests/skill.spec.ts` passes with `tests/fake-glab.mjs` on its own host.
- [ ] 2.5 Check in the running app: open `https://gitlab.example.com/parcels/api/-/merge_requests/12` in a hidden window. Verify with a screenshot that the message says gitlab.com only, the link stays in the field, and `outside(app)` and the fake GitLab log are empty.

## 3. The Mac app without glab

- [ ] 3.1 Remove the tests "says what is wrong when glab is missing" and "finds glab in a usual folder when the PATH is short", and the fake `glab` in the home folder, from `tests/mac-app.spec.ts`. Use the route from task 1.3 for "starts with the environment of Finder and opens a merge request" and for "keeps what `npm start` stored". Rename "login on gitlab.com does not use glab" to the scenario "Sign in from Finder". Its own `launch()` also always sets a loopback `CAIRN_OAUTH_SERVER`, so no packaged test can reach the real gitlab.com. Verify: `npm run test:mac` passes.
- [ ] 3.2 Check in the running app: build with `npm run mac`, start `out/cairn.app` with the Finder `PATH` and a fresh data folder. Verify with a screenshot that the start screen offers "Sign in with GitLab", and that no message names `glab`.

## 4. Docs and the other changes

- [ ] 4.1 In `README.md`, remove the paragraph about `glab` and `CAIRN_CLIENT_ID=`, and the `glab` part of the Finder note. Say that cairn works with gitlab.com only for now. Keep the note that the `reading-order` skill needs `glab`, because the skill still uses it. Verify: `grep -n glab README.md` finds only the skill note, and the link check in `./check --quick` passes.
- [ ] 4.2 In `.agents/skills/verify-cairn/features/login.md`, replace the gotcha about the fake `glab` with how `start()` signs in and how to stay signed out. Update the rows of the feature map in `.agents/skills/verify-cairn/features/README.md` that point at the tests from group 2. Verify: the feature map check in `./check --quick` passes.
- [ ] 4.3 In `openspec/changes/read-merge-request/tasks.md`, strike tasks 3.3, 3.4 and 5.3 with a note that `remove-glab` replaces them. Add one line to the `glab` part of `read-merge-request/design.md` and `mac-app/design.md` that points to this change. Verify: `openspec validate --all --strict` passes.
- [ ] 4.4 Check in the running app: follow the README from a fresh data folder with `npm start`. Verify the start screen offers "Sign in with GitLab", a gitlab.com link asks to sign in, and `./check` passes.

## Workflow follow-up

- Archive this change only after `read-merge-request`, `write-review`, `mac-app` and `agent-ready-repo`. Its MODIFIED requirements need their specs in `openspec/specs/` first.
- If `feat/agent-ready-rest` (commit `a6d6647`) is merged first, the `desktop-verification` delta here gives the same text, so nothing needs to change.
