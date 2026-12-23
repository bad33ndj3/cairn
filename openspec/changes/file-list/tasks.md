# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/file-list.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: the row rule

- [x] 1.1 Write `fileRow()` and `cutStart()` in `src/shared/file-row.ts`. Verify "Stones", "Reason or folder" and "Long path" with `npm run test:rules`.

## 2. The list

- [x] 2.1 Rows with stone, number, name, reason or folder and risk word, joined by the trail. Verify "Nine files with a reading order" and "No reading order".
- [x] 2.2 The tooltip on hover and keyboard focus, closed by Escape. Verify "Long path" and "Tooltip on keyboard focus".
- [x] 2.3 The head of the list and its width. Verify "Head of the list" and "Narrow window".
- [x] 2.4 The two state cards. Verify "Order written for an older commit" and "No reading order in the description".
- [x] 2.5 Add the row "File list" to the feature map of verify-cairn, with its page.
- [x] 2.7 The bar above a file: one fixed group at the right end. Verify "Viewed, next in one place" at 1440, 1000 and 700 px.
- [x] 2.6 The open file: a ring around the stone and a bold name, no fill and no line on the row. Verify "Stone of the open file" and "Open and viewed file".

## 3. Check in the running app

- [x] 3.1 Screenshots with `verify-cairn` of the 9-file sample, the long-path sample with its tooltip, and no reading order, at 1440 x 900. Verify that nothing overlaps and no text is hard to read.
