# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/merge-request-header.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: the turn rule

- [x] 1.1 Write `turnOf()`, `cutMiddle()`, `lineCounts()` and `unanswered()` in `src/shared/header.ts`. Verify every case of "Whose turn", "Long branch name" and "Changed lines" with `npm run test:rules`.

## 2. The header

- [x] 2.1 Title that wraps to two lines, Finish review top right with "· N pending". Verify "Long title" and "Pending comments on the button".
- [x] 2.2 The wants-to-merge line with the state word, the cut branch and the copy button. Verify "Long branch name" and "Copy the branch".
- [x] 2.3 The turn sentence in the header. Verify "Your turn", "Waiting for the author", "You approved", "Your own merge request", "New commits since your review", "New commits while you read" and "Merged".
- [x] 2.4 Tabs with counts and the line counts. Verify "Counts".
- [x] 2.5 Add the row "Merge request header" to the feature map of verify-cairn, with its page.

## 3. Check in the running app

- [x] 3.1 Screenshots with `verify-cairn` of the header with a long title and branch, your turn, approved and merged. Verify that nothing overlaps and no text is hard to read.
