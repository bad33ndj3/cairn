# Proposal

## Why

A reviewer often looks for one word on a page: a name, a number or a setting. cairn has no search, so Cmd+F does nothing. Scrolling does not help either, because a large diff draws only the lines on the screen, and old text and resolved threads are folded.

## What Changes

- Cmd+F (Ctrl+F on Linux) opens a search bar. It searches the page on the screen: the open file with its comments, the conversation, or the list of merge requests.
- The bar shows which match the user is at, such as "3 of 17".
- Enter and Cmd+G go to the next match. Shift+Enter and Shift+Cmd+G go to the previous one.
- All matches on the page are highlighted. The current one stands out.
- Text that is folded, or a line that is not drawn, is found too. Going there opens it.
- Escape closes the bar and gives the focus back.

This change is ready when every word in an open file, in its comments and in the conversation can be found with only the keyboard, and typing in the bar takes less than 100 ms in a diff of 50,000 lines.

Not in this change:

- Searching in other files, or in all changed files at once. That needs its own window and its own change.
- Searching for merge requests in GitLab.
- Replacing text, regular expressions, and a choice for upper and lower case.

## Capabilities

### New Capabilities

- `find-on-page`: the search bar, what it searches, and how the user goes through the matches.

### Modified Capabilities

None.

## Impact

- The search reads only text that cairn already has. It asks GitLab for nothing and stores nothing.
- No new dependency.

## Open Questions

- Does the search go on in the next file after the last match? Advice: no. The bar says what is on this page, and a search through all files gets its own window.
