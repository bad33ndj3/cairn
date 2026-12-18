# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/reading-order.spec.ts` and use the fake GitLab with invented files. Start the window at 1440 pixels with `CAIRN_WIDTH` unless a task says otherwise.

## 1. The riskiest part: keys and screen reader in the tree

- [x] 1.1 Build the tree from the ordered files in `src/shared/tree.ts`: folders before files, sorted by name, joined folders, numbers kept, placement by `pathOf`. Verify with tests in `src/shared/tree.test.ts` for "Nested folders", "Folder with one subfolder", "File in the top folder" and "Renamed or deleted file".
  Proof: `npx vitest run src/shared/tree.test.ts` passes, with one test named after each of the four scenarios.
- [ ] 1.2 Draw the tree with the roles of the tree view pattern, one roving tab stop and the names of design decision 3. Show it for now behind the "File tree" button only. Verify "Folder row" and "File row" with a window test that reads the roles, levels and names from the accessibility tree.
- [ ] 1.3 Handle Down, Up, Right, Left, Home, End, Enter and Space in the tree, and stop them from reaching the reader. Verify "One stop for Tab", "Move with the arrows", "Open a file with the keyboard" and "Keys of the reader", once in a code file and once in a Markdown file.
- [ ] 1.4 Add the keys of the tree to the Keys panel. Verify that a window test finds them in the panel, and that the panel covers no button at 900 pixels.
- [ ] 1.5 Check in the running app with `verify-cairn`: open every file of the sample in the tree with only the keyboard. Verify with a screenshot that the focus ring is visible on a folder and on a file.
- [ ] 1.6 Check with VoiceOver. This needs a person. Verify "Folder opens or closes", and that a folder and a file are read as in "Folder row" and "File row".

## 2. Switching between the views

- [ ] 2.1 Add the buttons "Reading order" and "File tree" next to "Hide", with `aria-pressed`, and store the choice as `fileList` in `localStorage`. Verify "Switch to the tree", "View is remembered" and "First time".
- [ ] 2.2 Show "not explained" on the row of a file outside the block, in both views, and keep the warnings about the order above the list. Verify "Not explained in the tree" and "Problems with the reading order in the tree".
- [ ] 2.3 Keep the order for going on, and open the folders of every file that opens. Verify "Next file in the tree" and "Open file in a closed folder" with `v`, "Continue at" and Back.
- [ ] 2.4 Let "Hide" and "Files, 0 of 8 viewed" bring the focus back to the current row in either view. Verify "Narrow window with the tree" and "Hide and show the tree" at 900 and at 1440 pixels.
- [ ] 2.5 Use only the files in view, and keep "No longer in this merge request" below the tree. Verify "Only the changes since your review" and "Stored version without a connection" with the fake offline.
- [ ] 2.6 Add an invented sample of 87 files in 12 folders to the tests, and open and close folders. Verify "First look", "Large merge request in the tree" and "Closed folder stays closed". Also verify that switching views takes less than 100 ms as the median of 10 runs, and write the numbers in `design.md`.
- [ ] 2.7 Add `.agents/skills/verify-cairn/features/file-tree.md`, a copy of `list.md` with its four headings, and a row in the feature map: capability `reading-order`, scenario "Switch to the tree", source `Review.tsx`, and a one-test command with a unique title fragment. Verify that `./check --quick` passes and that the command of the row runs one test.
- [ ] 2.8 Check in the running app: screenshots of both views at 1440 and 900 pixels, with the 8-file sample and the 87-file sample. Verify that no button wraps to a second line in the head of the list, and compare with `echt-Code.html` of the design canvas.

## 3. Viewed per folder

- [x] 3.1 Count per folder in `src/shared/tree.ts`: files, viewed files, open threads and pending comments, including subfolders. Verify with tests in `src/shared/tree.test.ts`, also for a file changed after viewing and for an incomplete list.
  Proof: the "Viewed per folder" tests in `src/shared/tree.test.ts` pass, including "File changed after viewing in a folder" (through `viewState`) and "Incomplete file list in the tree".
- [ ] 3.2 Show the count, the tick, the open threads and "Pending" on folder rows. Verify "Count in a folder", "Folder fully viewed", "File changed after viewing in a folder", "Incomplete file list in the tree" and "Threads in a closed folder".
- [ ] 3.3 Show names as text only and cut long names. Verify "Strange folder name" with a folder named `<b>` and a file name of 200 letters.
- [ ] 3.4 Check in the running app: mark 2 of the 5 files in one folder, restart, and look at the tree again. Verify with a screenshot that the folder shows "2 of 5 viewed" and that `fake.writes()` is empty.

## 4. Hand-off

- [ ] 4.1 In `openspec/changes/read-merge-request/tasks.md`, say at task 7.1 that the tree is done by `folder-view`. Verify that `openspec validate --all --strict` passes.
- [ ] 4.2 Run the full check. Verify that `./check` passes, including the window tests.

## Workflow follow-up

- Archive `read-merge-request` before this change, because this delta adds to its capability `reading-order`.
- The decisions in `proposal.md` are made. Change "Large merge requests" in `read-merge-request` before task 2.6, because the first decision changes how a large merge request looks.
