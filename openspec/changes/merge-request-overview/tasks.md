# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/overview.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: the first two groups from GitLab

- [x] 1.1 Teach `tests/fake-gitlab.ts` several merge requests, the two lists and the reviewers of each. The projects list comes with 3.1. The first merge request stays the one the old tests use. Verify that `./check` passes without a change to an old test. Proof: no old test changed for the fake. The list of 2.1 asks gitlab.com on every start screen, so `nothingAsked` in `tests/app.spec.ts` leaves out the requests of that list.
- [x] 1.2 Write the grouping rules in `src/shared/overview.ts`: the reviewer state, the stored review and the author decide the group. Verify "Your review is needed", "Nothing left to do for the user" and an unknown reviewer state with tests beside it. Proof: `src/shared/overview.test.ts`.
- [x] 1.3 Add `overview()` in main: the two lists, the reviewer calls through `get()`, and the next step from the store. Verify "Halfway", "Never opened", "New commits" and "Part cannot be fetched" with tests in `src/main/`. Count the requests: at most 6 at once. Proof: `src/main/overview.test.ts`.
- [x] 1.4 Measure `overview()` with 50 merge requests to review and 20 own, on a fake that waits 100 ms per request. Verify that the list is complete within 2 seconds, and write the numbers in `design.md` under "Measured". Proof: 1,444 ms. Coming back shows the last list at once ("Come back" in `tests/overview.spec.ts`).
- [x] 1.5 Check in the running app. Verify with verify-cairn: sign in on the fake, call `window.cairn.overview()` in the hidden window, and see both groups. Proof: the first test in `tests/overview.spec.ts`.

## 2. The list on the start screen

- [x] 2.1 Show the groups below the field for a link when signed in, with the next step, risk, viewed files and the time of the last change. Verify "Groups by who has to act", "Next step in words", "No reading order" and "Nothing waits" with window tests. Proof: "Groups by who has to act" in `tests/overview.spec.ts`. The number of projects in "Nothing waits" comes with 3.2.
- [x] 2.2 Ask again on focus and every 5 minutes, only on the start screen. Verify with a test that counts the requests while a review is open: none. Proof: the last test in `tests/overview.spec.ts`.
- [x] 2.3 Search and paste in the same field. Verify "Search", "Link", "Link to another server" and "Nothing found" with window tests. Proof: "Search or paste" in `tests/overview.spec.ts`, and `fits()` in `src/shared/overview.test.ts`. Enter opens the first merge request that fits.
- [x] 2.4 Add the page `overview.md` to the feature map of verify-cairn. Verify that `./check --quick` passes and the command of the row runs. Proof: `.agents/skills/verify-cairn/features/overview.md` and its row.
- [x] 2.5 Check in the running app. Verify with screenshots of the start screen with both groups, with nothing waiting, and with one project that did not answer. Proof: `overview-groups.png`, `overview-nothing.png`, `overview-missing.png` and `overview-lessons.png` from `tests/overview.spec.ts`, also "Drafts" and "Check again".

## 3. Projects

- [ ] 3.1 Add the `setting` table to the store, and `projects(search)` and `chooseProjects(ids)` in main. Check their arguments in `src/main/check.ts`. Verify "Find a project" with a test in `src/main/`.
- [ ] 3.2 Let the user choose projects from the overview, and filter by one project. Verify "Turn off a project" and "Come back" with window tests.
- [ ] 3.3 Check in the running app. Verify with a screenshot of the project choice and of a filtered list.

## 4. The other groups

- [x] 4.1 Add "Waiting for the author" to the rules and the list. Verify "Author has to act". Proof: `groupOf()` in `src/shared/overview.test.ts`; the list shows the group since `merge-request-list` ("Fifty rows" in `tests/merge-request-list.spec.ts`).
- [ ] 4.2 Add "No reviewer yet" for the chosen projects, closed at the start. Verify "No reviewer yet".
- [ ] 4.3 Show open threads, approvals and the pipeline per merge request. Verify "State at a glance" and "Not only color".
- [ ] 4.4 Check in the running app, with a screenshot of all four groups.

## 5. Settings and first setup

- [ ] 5.1 Make the settings page. Verify every scenario of "One page", "Account", "Projects" and "Copy the skill".
- [ ] 5.2 Make the first setup. Verify every scenario of "Short first setup".
- [ ] 5.3 Check in the running app, with screenshots of each step of the setup and of the settings page.
