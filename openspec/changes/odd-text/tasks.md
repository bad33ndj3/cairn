# Tasks

Names between quotes are scenarios in `specs/`. Tests use the fake GitLab with invented data.

## 1. What GitLab hides

- [x] 1.1 One rule says what is only a comment. Verify "Words between two comments" in `src/shared/blocks.test.ts`.
- [x] 1.2 A changed file shows every word. Verify "Comment in a changed file" and "Words between two comments" in `tests/odd-text.spec.ts`.
- [x] 1.3 Each field with words or an address reaches the page, for every kind of part that the parser gives. Verify `src/renderer/render.test.ts`, with "Picture that is not loaded" and "Link without words".
- [x] 1.4 "Show old text" shows another address. Verify "Another address" in `src/shared/blocks.test.ts` and `tests/odd-text.spec.ts`.
- [x] 1.5 Look at a changed file with comments, a picture and a link without words in the running app, in the three themes.

## 2. Too much to lay out

- [x] 2.1 The parser has a limit for depth, for signs, for lines, and for headings, quotes and lists. Verify "text that is too much to lay out" in `src/shared/blocks.test.ts`, with "Too many quotes or lists", and the time in `tests/speed.spec.ts`.
- [x] 2.2 The page shows such a part as it was written. Verify the same two scenarios in `tests/odd-text.spec.ts`.
- [x] 2.3 A text that cannot be drawn leaves the rest of the page. Verify "Text that cannot be drawn" in `tests/odd-text.spec.ts`.
- [x] 2.4 A window that cannot be drawn has a way back, and keeps what the user typed. Verify "Page that cannot be drawn" in `tests/odd-text.spec.ts`.
- [x] 2.5 Look at both states in the running app, in the three themes and at 700 px.

## 3. Lines of any length

- [x] 3.1 A job log is read in one pass. Verify "a line of a megabyte" in `src/shared/pipelines.test.ts`.
- [x] 3.2 So are a specification, the settings above a file and the fences of a comment. Verify "a line of a megabyte" in `src/shared/openspec.test.ts`, "a setting with a value of a megabyte" in `src/shared/blocks.test.ts` and "a comment never runs a command of GitLab" in `src/shared/body.test.ts`.
- [ ] 3.3 Each takes at most a second. Verify "the rules" in `tests/speed.spec.ts`.
- [x] 3.4 The window shows such a log. Verify "Very long line in a log" in `tests/odd-text.spec.ts`.

## 4. Names from outside

- [x] 4.1 One function asks a table for a name. Verify the tests with "a word of JavaScript" in `src/shared/viewed.test.ts`, `src/shared/watch.test.ts` and `src/main/reviews.test.ts`, and the unknown statuses in `src/shared/pipelines.test.ts` and `src/shared/checks.test.ts`.
- [x] 4.2 The window opens such a file, and marks it only when the user does. Verify "File with the name of a word of JavaScript" in `tests/odd-text.spec.ts`.
