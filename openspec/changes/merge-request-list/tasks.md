# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/merge-request-list.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: one status per row from GitLab

- [x] 1.1 Write `statusOf()`, the filters, the scopes and the projects in `src/shared/overview.ts`. Verify "One status per row", "Filters with counts" and "Project picker" with `npm run test:rules`.
- [x] 1.2 Add `overviewStates()` in main and the preload: each merge request of the last list on its own, 6 at a time. Verify the requests, a merge request that does not answer, and the time for 50 in `src/main/overview.test.ts`.
- [x] 1.3 Teach the fake GitLab `fifty()` (50 merge requests in 14 projects) and `inOneProject()`, with pipeline, conflict and threads only on the merge request on its own. Verify that `tests/overview.spec.ts` passes unchanged.

## 2. The list

- [x] 2.1 Rows of 40 px on one line, the next step in bold, the status with its icon, groups with heads that stay and fold. Verify "Fifty rows" and "Long title".
- [x] 2.2 Scope switch, status filters with counts, project picker. Verify "Counts per filter", "One project" and "Many projects".
- [x] 2.3 Keyboard and the place in the list. Verify "Keyboard" and "Come back".
- [x] 2.4 The line above the list. Verify "GitLab does not answer".
- [x] 2.5 Add the row "Merge request list" to the feature map of verify-cairn, with its page.

## 3. Check in the running app

- [x] 3.1 Screenshots with `verify-cairn` of 50 rows scrolled, a long title, the filters, the picker, one project and GitLab not answering. Verify that the next step stays on each row and no text is hard to read.

## 4. Two lines, and groups that follow the status

- [x] 4.1 `sectionOf()` and `arrange()` in `src/shared/overview.ts`, used by the window and by what main reads ahead. Verify "Something is wrong with a merge request of somebody else", "What to open first" and "Read ahead" in `src/shared/overview.test.ts` and `src/main/overview.test.ts`.
- [x] 4.2 Rows of 48 px on two lines, with the status, the age and the face in columns. This takes the place of the rows of task 2.1. Verify "Fifty rows", "Long title", "What every row has is quiet" and "Narrow window".
- [x] 4.3 "Updates from bots" and the drafts are one closed line each. Verify "Updates from bots".
- [x] 4.4 Nothing moves under the pointer or takes the focus away. Verify "Status arrives while the list is in use".
- [x] 4.5 Faces from the lists that cairn asks for anyway. Verify "Faces".
- [x] 4.6 The mark of a reading order, from the same reading as the risk. Verify "With a reading order", "Without a reading order" and "Order for an older commit".
