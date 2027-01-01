# Tasks

Names between quotes are scenarios in `specs/`. Tests use the fake GitLab with invented data.

## 1. What arrived

- [x] 1.1 `findArrived` looks at the thread and the place. Verify "The same words in two threads" and "The same words on two lines" in `src/shared/threads.test.ts` and `src/main/reviews.test.ts`.
- [x] 1.2 A sent text goes only when no other words took its place. Verify "Typing while a comment is on its way" in `src/main/reviews.test.ts` and in `tests/text-never-lost.spec.ts`.
- [x] 1.3 The panel shows the summary that the review has, and keeps no copy. Verify "Summary that arrived after all" and "Other words after a lost answer" in `tests/text-never-lost.spec.ts`.
- [x] 1.4 What was sent keeps its own place and its own words. Verify "More lines after a lost answer" in `src/main/reviews.test.ts` and in `tests/text-never-lost.spec.ts`.
- [x] 1.5 A comment that goes to the review keeps its place in GitLab. Verify "More lines while a comment goes to the review" in `src/main/reviews.test.ts`.

## 2. Another target branch

- [x] 2.1 Approve sends the head and the base that are on the screen, and stops when one of them is another. Verify "Another target branch just before approving" in `src/main/reviews.test.ts` and `tests/text-never-lost.spec.ts`.
- [x] 2.2 The fake GitLab refuses an approval like 19.7, and cairn says what is going on. Verify "Approval that GitLab refuses until the next push" in the same two files.
- [x] 2.3 Head and base name a version in every message from the screens, and in the stored text. Verify "Comment after another target branch" and "Comment on a file that left the merge request" in `src/main/reviews.test.ts` and in `tests/text-never-lost.spec.ts` ("Comment on the version before").
- [x] 2.4 The same for the marks. Verify "Viewed on the version before" in the same two files.
- [x] 2.5 What an older cairn stored stays readable. Verify "Text from an older cairn" in `src/main/reviews.test.ts` ("What a cairn from before this stored").
- [x] 2.6 A read that another target branch cuts through starts again. Verify "Another target branch while cairn reads" in `src/main/reviews.test.ts` ("While cairn reads the merge request").
- [x] 2.7 "Send now" works on the version before too, and the fake GitLab takes a line of an earlier version. Verify "Send now on the version before" in `src/main/reviews.test.ts`.
- [x] 2.8 A comment and a text on a removed line go along with their line, or have no line. Verify "Comment on a removed line after another target branch" and "Removed line that the new target branch does not have" in `src/shared/threads.test.ts`, `src/main/reviews.test.ts` and `tests/text-never-lost.spec.ts` ("Removed line after a new target branch").
- [x] 2.9 The quote comes from the version that the text belongs to. Verify "Quote after another target branch" in `src/main/reviews.test.ts` ("on the whole file without a quote") and `tests/text-never-lost.spec.ts` ("Quote after a new target branch" and "Quote after a push").
- [x] 2.10 A place that does not have the texts says of which version the number is. Verify "Number of a removed line without its texts" in `tests/text-never-lost.spec.ts` (also "in the changes since a review").
