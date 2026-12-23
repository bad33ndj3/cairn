# Tasks

Names between quotes are scenarios in `specs/`. All data is invented, and the fake GitLab waits 100 ms for each request.

## 1. The riskiest part: a stored merge request before GitLab answers

- [x] 1.1 Show the stored version and confirm it after. Verify "Slow GitLab", "Open without internet", "Push since" and "Access is gone". Proof: the group "Open what this computer has" in `tests/instant.spec.ts`, and `src/main/open-first.test.ts`.
- [x] 1.2 Read ahead with one budget for all requests. Verify "Next file", "Click while reading ahead", "Quickly through files", "File comes in during a click", "Text before the part for code", "Only in memory" and "Too many requests while reading ahead". Proof: `src/main/open-first.test.ts`, `src/main/budget.test.ts`, `tests/instant.spec.ts` and "a page of text does not wait for the diff library" in `tests/code.spec.ts`.

## 2. The list

- [x] 2.1 Two questions for the whole list, with the plain lists as the way back. Verify "Question too heavy". Proof: "The list in two questions" in `src/main/budget.test.ts`.
- [x] 2.2 Store the list. Verify "List after a restart", "Very first list", "Pointing at the list" and "Sign out". Proof: `tests/instant.spec.ts` and `src/main/budget.test.ts`.

## 3. Long pages

- [x] 3.1 Draw only the threads near the screen. Verify "Find a comment that is not drawn", "Link to a comment far down", "Keyboard through all threads" and "Back at the same place". Proof: `tests/instant.spec.ts`.
- [x] 3.2 Color the lines on the screen first. Verify "Very large diff". Proof: "the large pages" in `tests/speed.spec.ts`.
- [x] 3.3 Draw the results of Search anything in two steps. Proof: "Quick with many results" in `tests/search-anything.spec.ts`.

## 4. Measure in the running app

- [x] 4.1 Hold every wait to a limit in `./check`. Proof: `tests/speed.spec.ts`.
- [ ] 4.2 Run `npm run measure` on a Mac with a screen of 120 Hz, and add the numbers to design.md.
- [ ] 4.3 Check on gitlab.com that the question for the list gets an answer, and what it costs.

## 5. Whole layers less

- [x] 5.1 Read the files of a text search with a few questions. Verify "Files of a text search" and "Question for files refused". Proof: "Many files with one question" in `src/main/search.test.ts`, and "first text search" in `tests/speed.spec.ts`.
