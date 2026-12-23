# Read it once

## Why

An agent often makes the same edit in many files. In a counted review of 300 files, 240 pages showed the same two edits. Four of those pages were different by a few characters, and nobody finds those on page 37 or 166.

## What changes

- Files of one step with the same removed and added lines, letter for letter, are one row and one page.
- Files of that step with another edit stay on their own, with the word "differs". The page of the group shows what is different.
- `v` on the page marks every file of the group. Each file says that it was viewed as the same edit, and not opened.
- Files that only moved are a group of their own kind.

## Not in this change

- Edits that are almost the same. A group says "letter for letter", so it must be true.
- Groups in "Since your review". There cairn only knows the new lines of a file after it opened that file.
- Marking a folder as viewed. That stays rejected: a mark says that the user read the file. In a group, every changed line of every file was on the screen.
- GitHub.
