## 1. Independent reviews

- [x] 1.1 Give each run its own data and fake services. Verify two sign-ins can wait at once and the nine offline restarts recover the file, line, height and exact marks.
- [x] 1.2 Run setup twice in two fresh worktrees. Run the checks together. Verify each restarted window shows only its own mark and keeps screenshots after teardown.
- [x] 1.3 Exercise both agents separately. Verify each discovers the same skill and follows its launch steps.

## 2. Guidance and checks

- [x] 2.1 Link the guide, skill, scenarios, code and tests. Verify quick checks discover every mapped test without a window.
- [x] 2.2 Verify a broken link, low contrast, invalid skip and stale build each fail. Break a saved position and verify the failure names the file and line.
- [x] 2.3 Run the skill from a clean profile. Verify the doctor, link, offline result and retained report and images.
- [ ] 2.4 Verify all window sizes and keyboard focus in all three themes when light and OLED ship.
- [x] 2.5 Verify cairn's own login with a unique invented token against a loopback service, including redirects. Decision 18-12: glab leaves cairn, so no glab test. Proof: `src/main/oauth.test.ts` (the token goes only to GitLab) and `tests/login.spec.ts` (no token readable anywhere).

## 3. Pull requests

Decision 18-12 (later that day): the repo is public, so GitHub runs `Quick` on every pull request and `Full (macOS)` on ready ones. Both are required for a merge into main.
Decision 23-12: the Mac took half an hour, and three times in one day GitHub had none free. So a pull request runs `Quick` and `Window tests (Linux)`, and these two are required. `Full (macOS)` runs every night and before a release. An error that only a Mac shows can be on main for a day, but not in a release.
Decision 23-12 (later that day): the window tests took 3 minutes in four parts. Now twelve parts, with one window at a time in each. Sixteen parts were tried first: about 100 seconds for one pull request, but 179 seconds on average when five were pushed within three minutes, because GitHub runs 20 jobs at once and one run had 18. The numbers are in design.md. Two windows at a time on one computer were tried and dropped: 1.2 times faster, but opening a file of 500 kB took 5.8 of the 6 seconds it may take.
Decision 23-12 (evening): no full check on a Mac anymore, not at night and not before a release. The first one before a release took 33 minutes and failed on one speed test, because the Mac of GitHub drew 15 frames per second; the other 495 tests passed. Each Mac of the release now runs `npm run test:release`. An error that only a Mac shows outside the updater, the login and the start of the app is no longer found by CI. The speed tests run in `./check` on a computer of a developer.
The live checks: pull request #19 for 3.1 and 3.2, and pull request #18 (never merged) for 3.3.

- [x] 3.1 On GitHub verify a pull request runs quick checks and a second push cancels the old run. Proof: on #19, the second push cancelled run 50293831012 while its `Quick` still ran, and the draft skipped `Full (macOS)`.
- [x] 3.2 On GitHub verify ready-for-review and subsequent commits run the full macOS check for that revision, including hidden windows and offline restarts. Proof: on #19, ready-for-review started `Full (macOS)` (run 50293907013, which got no Mac from GitHub), and the next commit d78e414 passed it: 222 window tests in hidden windows, the 9 offline restarts included (run 50297748729).
- [x] 3.3 On GitHub force a desktop failure. Verify the report, screenshots and repeat command survive, then restore the test and verify a passing run. Proof: #18, run 50291880945 failed 1 of 222 tests and kept report.jsonl, the repeat command and screenshots in `desktop-evidence`; run 50294119264 passed after the restore.
- [x] 3.4 On GitHub verify a pull request runs the window tests on Linux in parts, and that `Window tests (Linux)` fails when one part fails. Proof: on #3, run 51359147644 failed parts 1 and 2 (a try with four windows at a time), and `Window tests (Linux)` failed with them. Run 51361918906 passed with sixteen parts: 387 tests passed, 21 skipped as on every Linux run.
- [ ] 3.5 On GitHub verify the full check on a Mac in the night, and before a release.
