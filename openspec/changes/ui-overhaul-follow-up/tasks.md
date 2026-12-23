# Tasks

A task is ticked only when everything in its verify line passes. (safe) or (careful): see the proposal.

## 1. Packages not built yet (BUILD.md section 4)

- [x] 1.1 Package 9 `merge` (careful: writes to GitLab). Continue from branch `build/merge` (commit `8489e0c`, unfinished, full check not run; it sits on package 8). Verify: the head SHA the user saw goes with the merge call, nothing merges without the dialog, and every "Merging" row of BUILD.md section 5 has a test.
- [x] 1.2 Package 6 `file-list-steps` (careful: reading-order format v2, parser in `src/shared/`, skill text in `src/skill/`, decision D1). Verify the "Done when" line of BUILD.md package 6.
- [x] 1.3 Package 7 `reading-restyle` (careful: spec and diff pages). Verify the "Done when" line of BUILD.md package 7.

## 2. Design review round 1 (15 screenshot pairs)

- [x] 2.1 Conversation tab without the file list on the left: two centred columns, about 990 px, 32 px gap. The file list belongs to the Files tab. (careful) Verify with a screenshot next to the design.
- [x] 2.2 Reading order in the right column of the conversation as a card with a full-width Continue button. The numbered trail that stood under it is gone again: the Files tab has it. (careful) Verify with a screenshot.
- [x] 2.3 A thread card in the conversation shows the diff lines it is about, and a reply field. (careful) Verify with a window test.
- [x] 2.4 Start screen without the old link field and the sign-out text; the table header right under the heading. (careful: many window tests use the link field) Verify that no test lost an assertion.
- [x] 2.5 Short lists centred at about 1200 px. (safe) Verify with a screenshot.
- [x] 2.6 "Too many requests" above the list as a card with icon, heading, the age of the list and Retry. (safe) Verify "Too many requests" in `states-follow-up`.
- [x] 2.7 Offline in the status bar says offline, and that pending comments stay on this computer. (safe) Verify "Offline" in `states-follow-up`.
- [x] 2.8 Review header on the page colour, title 22 px semibold, number lighter. (safe) Verify with a screenshot.
- [x] 2.9 Settings: theme order Lavender, Black, Light; chosen card and segments in accent text; content about 872 px wide. (safe) Verify with a screenshot.
- [x] 2.10 One state card component instead of `StateCard.tsx` and the card in `Checks.tsx`. (careful: shared component) Verify the tests of both packages.
- [x] 2.11 Commits: more space between title and author. Pipelines: lighter selection on the chosen job and row. (safe) Verify with a screenshot.
- [x] 2.12 List: fill Viewed and Risk from stored progress and the reading order, with fake list data for them. (careful) Verify with a window test.

## 3. The whole overhaul

- [x] 3.1 `color-scheme: dark` in `style.css`, `CodeDiff.tsx` and `diagram.ts`: follow the chosen theme. Verify the diff and a diagram in Light.
- [x] 3.2 Design review round 2 at 1440 × 900. The owner narrowed verification to changed screens in Black plus Home in Light and Lavender. No must-fix left.
  - Should-fix: shorten the fallback reading-order notice so Merge stays above the fold on small reviews.
  - Should-fix: bring the filter controls closer to the heading to reduce the gap before the table.
- [ ] 3.3 Full `./check` on macOS. Draft PRs skip the macOS job, so the window tests of this branch only ran on Linux with a virtual screen. Verify: green on macOS.
- [ ] 3.4 STYLE.md in the design: tokens `on-fill` (#ffffff) and `outline` (oled #76767d, light #80878e, lavender #948fa1), and drop the line that `dark` stays. Verify that STYLE.md and `design/tokens.json` agree.

## 4. Code review by Astra (2026-12-20, static, branch at 2d38db5)

Must-fix before merge to main:

- [x] 4.1 A job log is buffered whole before the 20 MB limit applies (`src/main/gitlab.ts:157`, `src/main/logs.ts:17`). A 500 MB trace can exhaust the main process. Stream it with bounded storage. (careful, not small) Verify with a fake log larger than the limit.
- [x] 4.2 A failed commit-list refresh keeps the old list under the new head (`src/renderer/Review.tsx:121`). After a push and a 403 on commits, old commits look current. (careful, small) Verify with a window test: push, then 403.
- [x] 4.3 The background fingerprint misses `detailed_merge_status` and `has_conflicts` (`src/main/gitlab.ts:211`, `src/main/reviews.ts:520`). Checks can say "Checking" forever while the bar says fresh. (careful, small) Verify with a unit test.
- [x] 4.4 Background refresh mixes the new merge verdict with the old head's pipeline (`src/renderer/Review.tsx:216`). "Ready to merge" can show next to "Pipeline failed". Keep the Checks inputs from one version. (careful, small) Verify with a window test.

Should-fix:

- [x] 4.5 Only the first 50 pipelines get details, but every row can be chosen (`src/renderer/Pipelines.tsx:39`); pipeline 51 shows "Loading the jobs…" forever. Fetch on demand. (safe, small)
- [x] 4.6 Refresh skips pipeline data when head and overall status stay the same (`src/renderer/Review.tsx:129`, `src/renderer/Pipelines.tsx:43`): jobs and logs of a running or retried pipeline go stale. (careful, small)
- [x] 4.7 Overlapping list refreshes have no ordering guard (`src/renderer/Overview.tsx:55`): an older answer can replace a newer list. Track a request generation. (careful, small)
- [x] 4.8 The no-access cover leaves window shortcuts active (`src/renderer/main.tsx:49`, `src/renderer/Review.tsx:532`): `v` on Back marks the hidden file viewed. (careful, small)
- [x] 4.9 "Every job passed" also shows for canceled, skipped, manual or allowed-to-fail jobs (`src/renderer/Pipelines.tsx:86`). (safe, small)
- [x] 4.10 The state requests of the list turn every failure into an empty status (`src/main/overview.ts:78`); an expired login or lasting 429 hides statuses without a word. Keep auth and throttling errors. (careful, small)
- [x] 4.11 Hardcoded sizes in new styles, such as `36px` in `src/renderer/pipelines.css:27` instead of `--size-control-large`. Extend the design check so it catches this. (safe, small)

Astra found no rule breaks (no renderer network or file access, no GitLab writes, no credentials) and no weakened tests.

## 5. Environment, for whoever continues

- [ ] 5.1 Proxy routes, for the owner: workflow dispatch (`POST …/actions/workflows/458912396/dispatches`), `POST …/pulls` and `POST …/issues`. Verify that CI can run the window tests on a branch.
- The window tests on Linux ran at one frame per second, because Chromium does not draw a hidden window there. `tests/app.ts` now shows it on Chromium's headless platform, so no Xvfb is needed.
- The sandbox needs Node 22.20 or newer (it has 20; Node 24 is in `~/.local/node`).
