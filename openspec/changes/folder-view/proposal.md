# Proposal

## Why

The file list shows every changed file in the reading order, one under another. In a large merge request a reviewer who looks for one file has to scan the whole list. A design review on 18 December 2026 found: "Without a folder view, files are hard to find again in large changes."

The change `read-merge-request` already asks for a file tree in its requirement "File tree", but does not say how it works, and its task 7.1 has no tree yet. This change says how.

## What Changes

- The file list gets two views: **Reading order**, as it is now, and **File tree**. A file tree shows the changed files inside their folders, like a folder on a computer. Two buttons at the top of the list switch between the views, next to "Hide".
- A file keeps its number from the reading order in the tree. "Viewed, next", `v` and "Continue at" still follow the reading order, in both views.
- A folder with only one subfolder and no files of its own is shown as one row, such as `openspec/changes/retry-parcels`.
- A folder can be closed and opened. A folder shows how many of its files are viewed, such as "2 of 5 viewed", and a tick when all are viewed. A closed folder also shows its open threads.
- When a file opens, its folders open too, so the current file is always visible in the tree.
- The tree works with only the keyboard, and VoiceOver, the screen reader of macOS, reads each row with its folder level, its state and its viewed count.
- cairn remembers the chosen view on this computer, for every merge request.

This change is ready when, in an invented merge request of 87 files:

- every file can be found by its folder and opened with only the keyboard;
- switching views keeps the numbers, the open file and the viewed marks, and takes less than 100 ms;
- VoiceOver reads a folder as its name, open or closed, and its viewed count, and a file as its number, name, level and whether it is viewed.

Not in this change:

- Marking a whole folder as viewed. A mark says that the user read the file.
- Search or a filter in the file list. Cmd+F searches the page already.
- Folders inside the reading order view. The grouping of more than 50 files stays in task 7.2 of `read-merge-request`.
- The color for test files. That stays in task 7.1 of `read-merge-request`. The tree uses the same name style, so the color appears in both views.
- Moving or renaming files, and showing files that the merge request does not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reading-order`: adds how folders look and behave in the file tree, the viewed count per folder, the keys and screen reader names of the tree, and the remembered choice of view. The requirement "File tree" from `read-merge-request` stays as it is.

## Impact

- Only the screens change: the file list in `src/renderer/Review.tsx` and its styles. Building the tree is a plain function in `src/shared/` with tests beside it.
- No new request to GitLab, no new data in SQLite, and no new dependency. The choice of view is stored in the window, like the choice between side by side and inline.
- The tree part of task 7.1 of `read-merge-request` is done by this change. Its delta adds to the capability `reading-order` of `read-merge-request`, so `read-merge-request` must be archived first.
- A new page in the feature map of `verify-cairn`, with its own window tests.

## Open Questions

- With more than 50 files, `read-merge-request` also groups the reading order by folder (requirement "Large merge requests", task 7.2). Does that stay, now that the tree exists? Advice: keep the groups by level (high and medium first, skipped last), but drop the groups by folder. Then there is one place for folders, and the reading order stays one order. This changes the requirement "Large merge requests" and its scenario "Large merge request without levels". Make that change inside `read-merge-request`, before its task 7.2 starts.
- The spec starts every merge request in the reading order until the user chooses the tree (scenario "First time"). Should a merge request without levels start in the tree instead? Its reading order is then only the files by path. Advice: no, always start in the reading order. One start is easier to learn and to test, and cairn remembers the tree for a user who chooses it once.
