# Tasks

Names between quotes are scenarios in `specs/`. Tests use the fake GitLab with invented data.

## 1. What arrived

- [x] 1.1 `findArrived` looks at the thread and the place. Verify "The same words in two threads" and "The same words on two lines" in `src/shared/threads.test.ts` and `src/main/reviews.test.ts`.
- [x] 1.2 A sent text goes only when no other words took its place. Verify "Typing while a comment is on its way" in `src/main/reviews.test.ts` and in `tests/text-never-lost.spec.ts`.
- [x] 1.3 The panel shows the summary that the review has, and keeps no copy. Verify "Summary that arrived after all" and "Other words after a lost answer" in `tests/text-never-lost.spec.ts`.
