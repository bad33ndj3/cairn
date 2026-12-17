# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes.

## 1. The riskiest part: lines that are not drawn

- [x] 1.1 Find matches in words, also with old and new words mixed. Verify with tests in `src/shared/find.test.ts`.
- [x] 1.2 Highlight in the diff, and go to a line that is not drawn while the focus stays in the bar. Verify "Line that is not drawn" and "Code".
- [x] 1.3 Measure typing in a diff of 50,000 lines. Verify "Large diff", and that the numbers are in `design.md`.

## 2. The bar

- [x] 2.1 Open, close and open again. Verify "Search bar" with one test per scenario.
- [x] 2.2 Count and go through the matches. Verify "Going through the matches" with one test per scenario.

## 3. Every page

- [x] 3.1 Search documents, comments, the conversation and the list. Verify "What is searched" with one test per scenario.
- [x] 3.2 Open what is folded. Verify "Text that is not visible" with one test per scenario.
- [x] 3.3 Say what was not searched. Verify "Honest about the result" with one test per scenario.

## 4. Check in the running app

- [x] 4.1 Search in a document, a diff and the conversation with only the keyboard. Verify with screenshots that the bar covers no button and the current match stands out.
- [ ] 4.2 Search with VoiceOver. Verify that the number of matches is read and typing is not interrupted.
