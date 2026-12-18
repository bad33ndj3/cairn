# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/reading-order.spec.ts` and use the fake GitLab with invented files. Start the window at 1440 pixels with `CAIRN_WIDTH` unless a task says otherwise.

## 1. The riskiest part: keys and screen reader in the tree

- [x] 1.1 Build the tree from the ordered files in `src/shared/tree.ts`: folders before files, sorted by name, joined folders, numbers kept, placement by `pathOf`. Verify with tests in `src/shared/tree.test.ts` for "Nested folders", "Folder with one subfolder", "File in the top folder" and "Renamed or deleted file".
  Proof: `npx vitest run src/shared/tree.test.ts` passes, with one test named after each of the four scenarios.
- [x] 1.2 Draw the tree with the roles of the tree view pattern, one roving tab stop and the names of design decision 3. Show it for now behind the "File tree" button only. Verify "Folder row" and "File row" with a window test that reads the roles, levels and names from the accessibility tree.
  Proof: "Folder row and File row: roles, levels and names in the accessibility tree, with one stop for Tab" in `tests/reading-order.spec.ts` reads role, level, expanded and name through `Accessibility.getFullAXTree`.
- [x] 1.3 Handle Down, Up, Right, Left, Home, End, Enter and Space in the tree, and stop them from reaching the reader. Verify "One stop for Tab", "Move with the arrows", "Open a file with the keyboard" and "Keys of the reader", once in a code file and once in a Markdown file.
  Proof: "One stop for Tab, Move with the arrows, Open a file with the keyboard, and Keys of the reader" passes; Enter opens `retry.ts` (code) and Space opens `proposal.md` (Markdown), and `b`, `v` and `t` still work from the tree.
- [x] 1.4 Add the keys of the tree to the Keys panel. Verify that a window test finds them in the panel, and that the panel covers no button at 900 pixels.
  Proof: "the keys of the tree are in the Keys panel, and at 900 pixels the panel covers no button" passes. To pass, the Keys panel now opens below its own button and scrolls (`.keys-panel` in `style.css`) instead of sitting at the bottom right.
- [x] 1.5 Check in the running app with `verify-cairn`: open every file of the sample in the tree with only the keyboard. Verify with a screenshot that the focus ring is visible on a folder and on a file.
  Proof: "every file of the sample opens in the tree with only the keyboard, with a visible focus ring" opens all 8 files with Tab, arrows and Enter; screenshots `focus-on-folder.png` and `focus-on-file.png` show the ring.
- [x] ~~1.6 Check with VoiceOver. This needs a person. Verify "Folder opens or closes", and that a folder and a file are read as in "Folder row" and "File row".~~ Dropped by the owner on 18-12: no VoiceOver check. The window tests check the names and keys.
  Open: needs a person with VoiceOver. The accessibility tree in 1.2 is what VoiceOver gets.

## 2. Switching between the views

- [x] 2.1 Add the buttons "Reading order" and "File tree" next to "Hide", with `aria-pressed`, and store the choice as `fileList` in `localStorage`. Verify "Switch to the tree", "View is remembered" and "First time".
  Proof: "Switch to the tree, First time, and View is remembered in another merge request" passes, after a restart and in merge request !13.
- [x] 2.2 Show "not explained" on the row of a file outside the block, in both views, and keep the warnings about the order above the list. Verify "Not explained in the tree" and "Problems with the reading order in the tree".
  Proof: "Not explained in the tree, and Problems with the reading order in the tree" passes. In the reading order "not explained" is a line of its own under the folder.
- [x] 2.3 Keep the order for going on, and open the folders of every file that opens. Verify "Next file in the tree" and "Open file in a closed folder" with `v`, "Continue at" and Back.
  Proof: "Next file in the tree, and Open file in a closed folder by v, Continue at and Back" passes.
- [x] 2.4 Let "Hide" and "Files, 0 of 8 viewed" bring the focus back to the current row in either view. Verify "Narrow window with the tree" and "Hide and show the tree" at 900 and at 1440 pixels.
  Proof: "Narrow window with the tree, and Hide and show the tree" passes at 900 and at 1440 pixels.
- [x] 2.5 Use only the files in view, and keep "No longer in this merge request" below the tree. Verify "Only the changes since your review" and "Stored version without a connection" with the fake offline.
  Proof: "Only the changes since your review: …" and "Stored version without a connection: …" pass.
- [x] 2.6 Add an invented sample of 87 files in 12 folders to the tests, and open and close folders. Verify "First look", "Large merge request in the tree" and "Closed folder stays closed". Also verify that switching views takes less than 100 ms as the median of 10 runs, and write the numbers in `design.md`.
  Proof: `tests/tree-sample.ts` holds 87 files in 12 folder rows. "First look: …" and "Large merge request in the tree, Closed folder stays closed, and switching takes less than 100 ms" pass; the median is 17 ms both ways, written in `design.md`.
- [x] 2.7 Add `.agents/skills/verify-cairn/features/file-tree.md`, a copy of `list.md` with its four headings, and a row in the feature map: capability `reading-order`, scenario "Switch to the tree", source `Review.tsx`, and a one-test command with a unique title fragment. Verify that `./check --quick` passes and that the command of the row runs one test.
  Proof: `./check --quick` passes, and `npm run test:app -- tests/reading-order.spec.ts -g 'Switch to the tree, First time'` runs 1 test, which passes.
- [x] 2.8 Check in the running app: screenshots of both views at 1440 and 900 pixels, with the 8-file sample and the 87-file sample, and compare with `echt-Code.html` of the design canvas. At 1440 no button wraps. At 900 the list is 220 pixels wide, so "Hide" moves to a second line, as it does on the design canvas. We accept that for now; a narrower head is later work.
  Open: at 1440 pixels the head stays on one line with 8 and 87 files. At 900 pixels the list is 220 pixels wide and the three buttons need about 240, so "Hide" goes to a second line. Fixing it needs a wider list or other buttons, which this change does not decide. Screenshots `order-8-1440.png`, `tree-8-1440.png`, `order-87-1440.png`, `tree-87-1440.png`, `order-8-900.png`, `tree-8-900.png`, `order-87-900.png`, `tree-87-900.png`; compared with `echt-Code.html`, which also lets the head wrap.

## 3. Viewed per folder

- [x] 3.1 Count per folder in `src/shared/tree.ts`: files, viewed files, open threads and pending comments, including subfolders. Verify with tests in `src/shared/tree.test.ts`, also for a file changed after viewing and for an incomplete list.
  Proof: the "Viewed per folder" tests in `src/shared/tree.test.ts` pass, including "File changed after viewing in a folder" (through `viewState`) and "Incomplete file list in the tree".
- [x] 3.2 Show the count, the tick, the open threads and "Pending" on folder rows. Verify "Count in a folder", "Folder fully viewed", "File changed after viewing in a folder", "Incomplete file list in the tree" and "Threads in a closed folder".
  Proof: "Count in a folder, Folder fully viewed, File changed after viewing in a folder, and Threads in a closed folder" and "Incomplete file list in the tree: …" pass; screenshot `closed-folder.png`.
- [x] 3.3 Show names as text only and cut long names. Verify "Strange folder name" with a folder named `<b>` and a file name of 200 letters.
  Proof: "Strange folder name: a folder named <b> and a file name of 200 letters are plain text, cut, with the full path" passes.
- [x] 3.4 Check in the running app: mark 2 of the 5 files in one folder, restart, and look at the tree again. Verify with a screenshot that the folder shows "2 of 5 viewed" and that `fake.writes()` is empty.
  Proof: "2 of 5 viewed in a folder stays after a restart, and nothing is written to GitLab" passes; screenshot `two-of-five-after-restart.png`.

## 4. Hand-off

- [x] 4.1 In `openspec/changes/read-merge-request/tasks.md`, say at task 7.1 that the tree is done by `folder-view`. Verify that `openspec validate --all --strict` passes.
  Proof: task 7.1 and the summary line in `read-merge-request/tasks.md` say so; `openspec validate --all --strict` gives 9 passed, 0 failed.
- [x] 4.2 Run the full check. Verify that `./check` passes, including the window tests.
  Proof: `./check` passes in 7 min 42 s: 410 rule tests, and 246 window tests passed with 4 skipped.

## Workflow follow-up

- Archive `read-merge-request` before this change, because this delta adds to its capability `reading-order`.
- The decisions in `proposal.md` are made. Change "Large merge requests" in `read-merge-request` before task 2.6, because the first decision changes how a large merge request looks.
