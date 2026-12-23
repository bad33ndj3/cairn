# Proposal

## Why

The header of a merge request shows the title, a state pill and the branches. It does not say whose turn it is. A reviewer who comes back has to read the conversation and the "Since your review" line to know if they must act. The new design puts one sentence in the header that says whose turn it is, a "wants to merge" line with a copy button for the branch, and tabs with counts.

## What Changes

- The title with its number. A long title wraps to two lines at most; the full title is in the tooltip.
- Finish review sits top right, next to the title, with the number of pending comments ("Finish review · 2 pending").
- One line below: the state in words (Open, Draft, Merged, Closed), "Sam wants to merge `branch` into `main` · opened 2 d ago" ("asked to merge" once it is merged or closed), and a button that copies the source branch. A long branch name is cut in the middle; the full name is in the tooltip and is what the button copies.
- On the same line, one sentence that says whose turn it is, such as "Your turn: 3 files left, 2 pending comments", "You requested changes. Waiting for Sam." or "You approved this". The rule lives in `src/shared/header.ts`.
- Tabs with counts: Conversation (open threads) and Files (changed files). Right of the tabs the added and removed lines, when GitLab gave every diff.
- Merged or closed: the sentence says so and that reading and comments still work.
- New commits while the user reads: the sentence says "Your turn: new commits came while you read" until the user takes the newer version.

This change is ready when:

- the sentence is right in five cases: your turn, waiting for the author, you approved, your own merge request, merged;
- a title of 400 characters takes two lines at most;
- a branch name of 90 characters is cut in the middle and the copy button copies all of it;
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- The Commits and Pipelines tabs. Their screens come with package 10 (`commits-and-pipelines`). Until then the header shows only the tabs with a screen behind them: Conversation and Files.
- Merge, Back to draft and Mark as ready (package 9, `merge`). The own merge request keeps Finish review, so pending answers can still be sent.
- "Ready to merge" for the own merge request. The review does not know the merge state of GitLab yet; package 9 needs it and adds it.
- Who merged or closed it, and when. The snapshot does not have it.

## Capabilities

### New Capabilities

- `merge-request-header`: title, state, branches, the turn sentence, tabs and Finish review.

### Modified Capabilities

None.

## Impact

- `src/renderer/Review.tsx` (header) and `src/renderer/style.css`. New rule file `src/shared/header.ts` with unit tests.
- The words "You approved this", "You requested changes" and "You sent your comments" stay, now inside the turn sentence (class `turn`, no longer `decided`).
- The state pill is gone: the state is a bold word, as in the design ("No tinted badges"). The test of `on-fill` in `tests/app.spec.ts` checks an avatar instead.
- No new request to GitLab, nothing stored, no new dependency.

## Open Questions

- Should the Commits tab open the existing "Since your review" view until package 10? Advice: no. That view shows changes, not commits, and it only exists for a returning reviewer. A tab that sometimes leads somewhere else is more confusing than a missing tab.
- Should an own merge request hide Finish review, as the design does? Advice: keep it until package 9 decides what the own merge request shows. Hiding it now would leave pending answers without a way to send them together.
