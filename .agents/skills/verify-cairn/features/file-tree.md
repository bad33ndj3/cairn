# File tree

## Sub-features

Switch the file list between the reading order and a tree of folders. Open and close folders, move with the arrow keys, see per folder how many files are viewed, see the type of a file as an icon, see the open file by a short bar before its row and a bold name, and keep the choice for the next merge request.

## How to get to it (user POV)

Open Send failed parcels again and go to Files. Click File tree in the head of the list, next to Hide. Click a folder to close it, or use the arrows, Enter and Space. Click Reading order to go back.

## Driving it with Playwright

Use `sample` for 8 files or `large` from `tests/tree-sample.ts` for 87 files in 12 folders. Click `getByRole("button", { name: "File tree", exact: true })` and find `getByRole("tree", { name: "File tree" })`. Rows have `data-path`; a folder row clicks on its `.folder-row`. Read levels and expanded state with the CDP call `Accessibility.getFullAXTree`, because Playwright's `level` only reads `aria-level`. The icon is `.file-icon` with the type in `data-type`; it has no role or name. Check that `fake.writes()` stays empty.

## Gotchas

The type comes only from the name, see [file-type.ts](../../../../src/shared/file-type.ts). A new icon must reach 3:1 in all three themes: run `tests/file-type-icons.spec.ts`. The choice is stored as `fileList` in `localStorage`, so a second test in the same profile starts in the tree. With 50 files or fewer every folder starts open; with more only the folders of the current file are open. At 900 pixels the list is hidden first: click "Files, 0 of 8 viewed". Wait for `[data-line]` before Hide in a code file, or the lazy code view takes the focus away.
