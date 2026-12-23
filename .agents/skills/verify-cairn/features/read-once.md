# Read it once

## Sub-features

Files of one step with the same removed and added lines are one row, "Same edit · N files", and one page. Files that only moved are "Only moved · N files". Files of the step with another edit say "differs". `v` marks the whole group. The rules are in `src/shared/same-edit.ts`, the page is `src/renderer/SameEdit.tsx`. The choices are in the [design](../../../../openspec/changes/read-once/design.md).

## How to get to it (user POV)

Open a merge request where 3 or more files have the same edit, and open Files. Choose the row "Same edit" or press `v` until it opens. "Same as N files" in the bar of a single file goes there too.

## Driving it with Playwright

Run `npm run test:app -- tests/read-once.spec.ts`. The row of a group is `.rail [data-group="<first path>"]`, a single file is `.rail [data-path="<path>"]`. The title of the page is `main .same-title`. "The counted example" presses `v` through 300 files and expects 29 pages. The sample is in `tests/read-once-sample.ts`.

## Gotchas

Sample files with the same changed lines become a group, also in tests about something else. Give each file its own changed line when a test needs single rows. "Since your review" has no groups. Up to 9 files that look like a larger group stay on their own.
