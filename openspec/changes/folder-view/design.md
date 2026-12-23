# Design

## Context

See proposal.md for the reason. The file list today:

- `src/renderer/Review.tsx` draws the list as a `nav` named "Changed files". Each file is a button with its number, name, folder, level, open threads and marks such as "Pending".
- The list has two groups. With a reading order from the description: "Reading order" and "Not in the reading order, not explained". Without one: "OpenSpec" and "Other files". `orderFiles` in `src/shared/order.ts` makes the order without a block.
- "Viewed, next", `v` and "Continue at" use `nextUnread` from `src/shared/viewed.ts`. They never look at the list on the screen.
- At 1200 pixels or less `useFileList` hides the list. "Hide" and "Files, 0 of 8 viewed" switch it, and the focus moves to the button that brings the list back.
- The readers listen for keys on the whole window: `j`, `k` and the arrows in `CodeDiff.tsx` and `MarkdownFile.tsx`, and `b`, `v` and `t` in `Review.tsx`. All of them skip a key that is already handled (`event.defaultPrevented`).
- The choice between side by side and inline is stored with `localStorage` in `CodeFile.tsx`.
- The design canvas `echt-Code.html` shows two buttons, "Reading order" and "File tree", next to "Hide". Its tree keeps the numbers and joins folders with one subfolder.

## Goals / Non-Goals

**Goals:** one order for going on, whatever the view; a tree that follows a known pattern for keys and screen readers; no new data outside the window.

**Non-Goals:** a second order, a filter, and storing which folders are open. Folders are cheap to open again, and a stored state goes stale after a new commit.

## Decisions

### 1. A switch between two views, not folders inside "Other files"

The list gets two buttons: "Reading order" and "File tree". The reading order view stays as it is.

Alternatives:

- **Folders only inside "Other files".** This keeps one list. But "Other files" exists only without a reading order block. With a block, every file is in "Reading order" or "Not in the reading order", so the folders would not help. It also does not help to find an OpenSpec file.
- **Only a tree, with numbers.** The numbers then jump up and down the list. The order of the author is the main idea of cairn, so it must stay readable from top to bottom.
- **Folder names as captions inside the reading order.** A folder then appears many times, as often as the order leaves it and comes back.

The switch is what the requirement "File tree" of `read-merge-request` and the design canvas already describe.

### 2. The tree is built from the reading order, in shared code

A plain function in `src/shared/tree.ts` takes the ordered files in view and returns folders and files. Each file keeps its number. The same function joins a folder with one subfolder and no files, and counts per folder: files, viewed files, open threads and pending comments. It takes the viewed state and the counts as functions, so it does not know about React or GitLab. Tests stand beside it in `src/shared/tree.test.ts`.

Placement uses `pathOf`: a renamed file goes under its new path, a deleted file under its old path. That is the same path that the reading order and the viewed marks use.

The tree has no group headings. Today "not explained" is only the heading of a group, so in the tree it becomes a fact of the row: a file outside the block of the author says "not explained" on its row. The one part that draws a file adds it in both views. The warnings about the reading order and the skipped steps stay above the list in both views.

### 3. The tree follows the WAI-ARIA tree view pattern

The [tree view pattern](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/) of the W3C says which roles, states and keys a tree has. A screen reader expects exactly those.

- The list is one element with `role="tree"`. Each row is a `treeitem`. The files of a folder are in an element with `role="group"`, so the screen reader knows the level and the position without extra numbers.
- A folder has [`aria-expanded`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-expanded). The open file has `aria-current="page"`, as in the reading order view now.
- Only one row has `tabindex="0"`; the others have `-1`. This is called a roving tab stop. The arrows move it.
- The `treeitem` itself takes the focus. There is no button inside it, because a control inside a `treeitem` is not reachable with the keys of the pattern.
- The name of a row is its visible text, plus words that only a screen reader gets for what the eye sees as a color or a tick. This is how the row says "Viewed" today.

Keys, from the pattern: Down, Up, Right, Left, Home, End, and Enter and Space to open a file. Typing a letter to jump to a name is optional in the pattern. It is left out, because `v`, `b` and `t` are letters with their own meaning in cairn.

### 4. The tree handles its own keys first

The tree handles its keys in a React `onKeyDown` and calls `preventDefault`. React listens at the root of the app, which lies inside the window, so this runs before the bubbling listeners on the window ([React 17 event delegation](https://legacy.reactjs.org/blog/2020/10/20/react-v17.html#changes-to-event-delegation)). The search in `Find.tsx` listens earlier, in the capture phase, but only for Cmd+F and Cmd+G, which the tree does not use. The readers then see `defaultPrevented` and do nothing. Letters are not handled by the tree, so `v`, `b` and `t` keep working.

### 5. Which folders are open lives only in the window

The open folders are a set in the state of `Review`, for this merge request.

- At the start: all folders open with 50 files or fewer. With more, only the folders of the open file, and after the conversation also those of the first file that is not viewed.
- When a file opens, its folders are added to the set.
- A folder the user closes is removed, and stays closed until the user opens it or a file inside it opens.

The limit of 50 is the same as in "Large merge requests".

### 6. The choice of view is stored like the layout

`localStorage` keeps `fileList` as `order` or `tree`, as `CodeFile.tsx` does for `layout`. It stays after a restart ([Web Storage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)). It is one choice for all merge requests and every window width. Main and SQLite are not involved, so no new message between the parts of the app is needed.

### 7. The narrow window stays as it is

The two buttons stand in the head of the list, next to "Hide". `useFileList` does not change. Only its focus target changes: after "show" it looks for the current row in either view.

## Risks / Trade-offs

- [Deep folders eat the width of a narrow list] → Joined folders save levels. The step per level is small, and names are cut with the full path in the `title`, as in "Long path".
- [Two views show a file in two ways] → One part draws the facts of a file: number, name, level, "not explained", threads and marks. Both views use it.
- [VoiceOver in Electron may read a tree in its own way] → Check by hand with VoiceOver at the end of the keys group. A test checks the roles and names in the accessibility tree, which is what a screen reader gets.
- [The delta adds to `reading-order`, which is still in `read-merge-request`] → Archive `read-merge-request` first. The new requirement names differ from the existing ones, so nothing is replaced.
- [Paths are written by other people] → Names are only shown as text by React. A test uses a name with `<b>` in it.
- [87 files may make switching slow] → The tree is built once per list of files and viewed marks. Task 2.6 measures that switching takes less than 100 ms.
  Measured on 18 December 2026 with the 87-file sample at 1440 pixels, from the click until the frame after the change has started (two animation frames), 10 runs each:
  to the tree 17, 17, 17, 17, 17, 17, 17, 17, 17, 16 ms (median 17 ms); to the reading order 12, 17, 16, 17, 17, 17, 16, 16, 17, 17 ms (median 17 ms).
  Both medians are about one frame of 60 Hz.

## Migration Plan

Nothing to move. Without a stored choice the list shows the reading order, as it does now.
