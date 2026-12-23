# Proposal

## Why

A reviewer often wants to point someone to a merge request, a comment or a file. Today cairn copies only the source branch and a commit id. For a link, the user has to open GitLab first.

## What Changes

- "Copy link" in the header of an open review copies the link of the merge request. In a narrow window it is only the icon.
- A copy button on every comment that is in GitLab, first comments and answers, in the conversation and beside code and text. It copies the link to that one comment. It shows when the user points at the comment or reaches the button with Tab.
- A copy button behind the path of an open file copies the full path in the repository.
- All copy buttons are one component with one confirmation: the copy icon turns into a check mark for a moment, with a small animation, and cairn says it for a screen reader. When copying fails, cairn says so. The buttons for the source branch, the commit id and the skill get this too. "Copy skill" keeps its words, so the button keeps its size.
- A pasted link to an answer opens at that answer. Until now it opened at its thread, and in a long thread the answer was not on the screen.

This change is ready when:

- each kind of copy puts the right text on the clipboard, in a window test;
- a copied link to answer 28 of 30 opens with that answer on the screen, in the conversation, beside code and beside text;
- the buttons are on the screen in a window of 640 pixels, in all three themes;
- `./check` passes.

Not in this change:

- A copy button on a row of the merge request list. A row is one button. A second button in it would be one more Tab stop on each row, and a button for only the mouse cannot be reached with the keyboard.
- A link to a line or a selection of code. That is an idea for later.
- A new shortcut.

## Capabilities

### New Capabilities

- `copy-links`: copying links and paths from a review, and opening a copied link.

### Modified Capabilities

None.

## Impact

- New `src/renderer/CopyButton.tsx`, used in `Review.tsx`, `Threads.tsx`, `Commits.tsx` and `Settings.tsx`. `noteLinkOf()` in `src/shared/link.ts` makes the link to a comment.
- The target of a page can name one comment in a thread (`review-context.ts`).
- No new request to GitLab, nothing stored, no new dependency.
