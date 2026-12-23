# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/conversation.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: comments that were not sent

- [x] 1.1 A card in Finish review and in the conversation for comments that GitLab refused. Verify "One of several comments not sent" and "Try again sends no second copy".

## 2. The Checks card

- [x] 2.1 Write `verdictOf()`, `summaryOf()` and `checksOf()` in `src/shared/checks.ts`. Verify the order of reasons and the lines with `npm run test:rules`.
- [x] 2.2 Keep the merge facts in the snapshot (`src/main/gitlab.ts`) and carry them to a newer version. Verify with the window test "Not mergeable".
- [x] 2.3 The Checks card in the side column, that folds. Verify "Not mergeable" and "The card folds".

## 3. The page

- [x] 3.1 The description as a page, threads and comments on cards, the side column. Verify "The description as a page".
- [x] 3.2 Finish review as a dialog in the middle with Close and the warning about unread files. Verify "Unread files" and the old tests of `tests/review.spec.ts`.
- [x] 3.3 Add the row "Conversation" to the feature map of verify-cairn, with its page.

## 4. Check in the running app

- [x] 4.1 Screenshots with `verify-cairn` (oled, 1440 x 900) of the conversation, the Checks card open and folded, Finish review with unread files, and a comment that was not sent. Verify that nothing overlaps and no text is hard to read.
