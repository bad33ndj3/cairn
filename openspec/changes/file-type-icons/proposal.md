# Proposal

## Why

In the file tree every file row looks the same. A reviewer has to read the end of each name to see which files are Go, TypeScript or YAML. The owner asked for "the code type icon, so a gopher and ts and so on".

## What Changes

- Each file row in the **File tree** shows a small icon for its type, between the number and the name. Go has the gopher.
- A type that cairn does not know gets one quiet file icon.
- The repository and the app carry the source and the licenses of the icons.

This change is ready when every type in `src/shared/file-type.ts` shows its icon in the tree, the names that a screen reader reads are the same as before, every icon reaches 3:1 in the three themes, and a tree of 1,000 files opens as fast as before.

## Not in this change

- Icons in the "Reading order" list, in Cmd+K or in the bar above a file.
- Icons for folders.
- A type from the content of a file.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `reading-order`: adds the icon of the file type to the rows of the file tree.

## Impact

A rule in `src/shared/`, one small component, one style sheet and 24 SVG files. No new dependency, no request and no stored data. `folder-view` must be archived first, because it adds the tree to `reading-order`.
