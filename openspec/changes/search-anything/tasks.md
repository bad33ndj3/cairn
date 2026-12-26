# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/search-anything.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: text in all files

- [x] 1.1 Add `searchText` in main: read the changed files of one version with `text()`, match with `matcher()`, and answer with at most 500 lines, the counts and the skipped files. Check its arguments in `src/main/check.ts`. Verify with tests beside it in `src/main/` for "Find a line", "Words across lines", "Deleted file", "Many matches" and "File that cannot be searched", and that a wrong ref, head or overlong words are refused. Proof: `src/main/search.test.ts` and `src/shared/search.test.ts`.
- [x] 1.2 Read at most four files at a time, only after a question, and stop with `stopSearch`. Verify "Reading files only when needed" with one test per scenario, which counts the requests to the fake GitLab. Proof: at most 4 held requests at once, and after `stopSearch` none.
- [x] 1.3 Measure a search in a merge request of 200 files and 50,000 lines that is stored. Verify "Large merge request", and that the numbers are in `design.md` under "Measured". The search itself may take 200 ms, because a key can wait 100 ms before it. Above that, move the search to a worker thread first. Proof: 13 to 14 ms in main and complete 14 to 18 ms after the last key in the window, in `design.md` under "Measured".
- [x] 1.4 Keep searching stored files without a connection, and say when the login ended. Verify "Loss of connection" and "Login ended" with tests in `src/main/`.
- [x] 1.5 Check in the running app. Verify with verify-cairn: open the sample merge request, call `window.cairn.searchText` in the hidden window, and see the counts go up to all files. Proof: `tests/search-anything.spec.ts`, from fewer than 7 to 7 of 8 searched; the picture is skipped and never asked for.

## 2. The window

- [x] 2.1 Open and close a modal dialog with Cmd+K, give the focus back, and keep the words. Verify "Search window" with one test per scenario. Proof: six tests under "Search window" in `tests/search-anything.spec.ts`.
- [x] 2.2 Make the field a combobox with a grouped listbox. Arrows choose, Enter does, the first result is chosen. Verify "Choose a result" and "First result". Proof: "Choose a result" and "First result" in `tests/search-anything.spec.ts`.
- [x] 2.3 Say the number of results and the chosen result in a polite status. Verify "Screen reader" by reading the status text and `aria-activedescendant` in the test. Proof: "Screen reader" reads the status, such as "9 results. src/retry.ts, Files.", and `aria-activedescendant`.
- [x] 2.4 Add the page `search-anything.md` with the four headings of `list.md`, and a row in the feature map. Verify that `./check --quick` passes and the command of the row runs. Proof: `.agents/skills/verify-cairn/features/search-anything.md`, and the row "Open at the line:" passes.
- [x] 2.5 Check in the running app. Verify with screenshots on the start screen and in a review, in the dark and the light theme, that the focus is visible and no text is cut off. Only the dark theme: cairn has no light theme yet. Proof: `review-empty-field.png`, `review-parcel.png` and `start-screen.png` in `.verify/evidence/fa20d190-35b4-4c08-99fe-a1e28b713b07`; the test checks the outlines and that no text is cut off.

## 3. Actions, merge requests and files

- [x] 3.1 Rank names with a plain function in `src/shared/`. Verify with tests beside it, also that "send ts" finds `src/send.ts` and that a word at the start comes first. Proof: `src/shared/rank.test.ts`.
- [x] 3.2 Let each screen register its actions, and make the Keys panel from the same list, with a line for Cmd+K. Verify "Actions" with one test per scenario, and that the Keys panel still shows every key it shows today. Proof: four tests under "Actions", and "Keys panel" compares every line of today plus Cmd k.
- [x] 3.3 Offer the recent merge requests and a pasted link. Verify "Merge requests" with one test per scenario. Proof: two tests under "Merge requests"; a wrong link gives the same `notALink` text as the start screen.
- [x] 3.4 Offer the changed files, and the groups in their order. Verify "Files" and "Groups of results" with one test per scenario. Proof: four tests under "Files and groups".
- [x] 3.5 Measure typing with 200 files and the recent merge requests. Verify "Actions, merge requests and files". cairn keeps at most 20 recent merge requests, so the plan's 50 cannot be in the window. In the window, with 200 files, the screen changes 0 to 9 ms after each key. Ranking 200 files and 50 invented merge requests takes 0.15 ms a key (`src/shared/rank.test.ts`). Both are far below 100 ms.
- [x] 3.6 Add Cmd+K to `README.md`, next to Cmd+F. Verify that `./check --quick` passes.
- [x] 3.7 Check in the running app. Verify with only the keyboard that "Next thread", a merge request and a file can each be found and chosen. Proof: `keyboard-next-thread.png`, `keyboard-file.png` and `keyboard-merge-request.png` in `.verify/evidence/fa20d190-35b4-4c08-99fe-a1e28b713b07`.

## 4. Text results in the window

- [x] 4.1 Show the text group, ask again every 300 ms while files are read, and keep the chosen result. Verify "Still reading" and "No matches" in the window. Proof: "Still reading" and "No matches" under "Text results in the window".
- [x] 4.2 Open a chosen line with the Cmd+F bar on the same words. Verify "Open at the line", "Words only in the source of a page" and "Newer version". Proof: "Open at the line", "Words only in the source of a page" and "Newer version".
- [x] 4.3 Show titles, paths and lines as plain text, each line in its own direction. Verify "Markup in a line" and "Characters that change the direction" with invented lines that hold HTML, a link and a direction character. Proof: "Markup in a line and in a title, and characters that change the direction".
- [x] 4.4 Check in the running app. Verify with screenshots that a long line is cut around the match, the words stand out, and the progress line reads "Searched 40 of 52 files" while files are read. Proof: `searched-40-of-52.png` in `.verify/evidence/fa20d190-35b4-4c08-99fe-a1e28b713b07`.
- [x] 4.5 Let Back return to the page before a result. Verify "Back after a result" with a test for a file, a line in another file and a line in the same file, from code and from a page of text. Proof: the tests under "Back after Search anything" in `tests/search-anything.spec.ts`.

## 5. Check in the running app

- [x] 5.1 Go from Cmd+K to a word in another file and through its matches, with only the keyboard. Verify with screenshots that the window and the Cmd+F bar cover no button and the current match stands out. Proof: `cmd-k-courier.png`, `cmd-f-first-match.png` and `cmd-f-next-match.png` in `.verify/evidence/fa20d190-35b4-4c08-99fe-a1e28b713b07`; the test checks that the bar covers no button.
- [x] ~~5.2 Search with VoiceOver. Verify that the number of results and the group of the chosen result are read, and that typing is not interrupted.~~ Dropped by the owner on 18-12: no VoiceOver check. Task 2.3 tests the status text and `aria-activedescendant`.

## 6. The app itself

- [x] 6.1 Offer Settings, its parts and its choices, only for typed words. Verify "The app itself" with one test per scenario. Proof: the tests under "The app itself" in `tests/search-anything.spec.ts`, and "Switch account" in `tests/choose-account.spec.ts`.
- [x] 6.2 Open Settings over a review and keep the review. Verify "Settings from a review" and "Signed out in Settings".
