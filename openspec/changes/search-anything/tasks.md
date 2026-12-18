# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/search-anything.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: text in all files

- [x] 1.1 Add `searchText` in main: read the changed files of one version with `text()`, match with `matcher()`, and answer with at most 500 lines, the counts and the skipped files. Check its arguments in `src/main/check.ts`. Verify with tests beside it in `src/main/` for "Find a line", "Words across lines", "Deleted file", "Many matches" and "File that cannot be searched", and that a wrong ref, head or overlong words are refused. Proof: `src/main/search.test.ts` and `src/shared/search.test.ts`.
- [x] 1.2 Read at most four files at a time, only after a question, and stop with `stopSearch`. Verify "Reading files only when needed" with one test per scenario, which counts the requests to the fake GitLab. Proof: at most 4 held requests at once, and after `stopSearch` none.
- [ ] 1.3 Measure a search in a merge request of 200 files and 50,000 lines that is stored. Verify "Large merge request", and that the numbers are in `design.md` under "Measured". The search itself may take 200 ms, because a key can wait 100 ms before it. Above that, move the search to a worker thread first.
- [x] 1.4 Keep searching stored files without a connection, and say when the login ended. Verify "Loss of connection" and "Login ended" with tests in `src/main/`.
- [x] 1.5 Check in the running app. Verify with verify-cairn: open the sample merge request, call `window.cairn.searchText` in the hidden window, and see the counts go up to all files. Proof: `tests/search-anything.spec.ts`, from fewer than 7 to 7 of 8 searched; the picture is skipped and never asked for.

## 2. The window

- [ ] 2.1 Open and close a modal dialog with Cmd+K, give the focus back, and keep the words. Verify "Search window" with one test per scenario.
- [ ] 2.2 Make the field a combobox with a grouped listbox. Arrows choose, Enter does, the first result is chosen. Verify "Choose a result" and "First result".
- [ ] 2.3 Say the number of results and the chosen result in a polite status. Verify "Screen reader" by reading the status text and `aria-activedescendant` in the test.
- [ ] 2.4 Add the page `search-anything.md` with the four headings of `list.md`, and a row in the feature map. Verify that `./check --quick` passes and the command of the row runs.
- [ ] 2.5 Check in the running app. Verify with screenshots on the start screen and in a review, in the dark and the light theme, that the focus is visible and no text is cut off.

## 3. Actions, merge requests and files

- [ ] 3.1 Rank names with a plain function in `src/shared/`. Verify with tests beside it, also that "send ts" finds `src/send.ts` and that a word at the start comes first.
- [ ] 3.2 Let each screen register its actions, and make the Keys panel from the same list, with a line for Cmd+K. Verify "Actions" with one test per scenario, and that the Keys panel still shows every key it shows today.
- [ ] 3.3 Offer the recent merge requests and a pasted link. Verify "Merge requests" with one test per scenario.
- [ ] 3.4 Offer the changed files, and the groups in their order. Verify "Files" and "Groups of results" with one test per scenario.
- [ ] 3.5 Measure typing with 200 files and 50 recent merge requests. Verify "Actions, merge requests and files".
- [ ] 3.6 Add Cmd+K to `README.md`, next to Cmd+F. Verify that `./check --quick` passes.
- [ ] 3.7 Check in the running app. Verify with only the keyboard that "Next thread", a merge request and a file can each be found and chosen.

## 4. Text results in the window

- [ ] 4.1 Show the text group, ask again every 300 ms while files are read, and keep the chosen result. Verify "Still reading" and "No matches" in the window.
- [ ] 4.2 Open a chosen line with the Cmd+F bar on the same words. Verify "Open at the line", "Words only in the source of a page" and "Newer version".
- [ ] 4.3 Show titles, paths and lines as plain text, each line in its own direction. Verify "Markup in a line" and "Characters that change the direction" with invented lines that hold HTML, a link and a direction character.
- [ ] 4.4 Check in the running app. Verify with screenshots that a long line is cut around the match, the words stand out, and the progress line reads "Searched 40 of 52 files" while files are read.

## 5. Check in the running app

- [ ] 5.1 Go from Cmd+K to a word in another file and through its matches, with only the keyboard. Verify with screenshots that the window and the Cmd+F bar cover no button and the current match stands out.
- [x] ~~5.2 Search with VoiceOver. Verify that the number of results and the group of the chosen result are read, and that typing is not interrupted.~~ Dropped by the owner on 18-12: no VoiceOver check. Task 2.3 tests the status text and `aria-activedescendant`.
