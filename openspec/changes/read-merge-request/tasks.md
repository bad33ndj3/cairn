# Tasks

Names between quotes are requirements in `specs/`. Every group ends with a check in the running app.

`agent-ready-repo` has its own tasks for `./setup`, `./check` and the fake GitLab. Build its first part together with group 3.

## First usable version

This version reads and comments on the Markdown files and the code files of a merge request. It exists before most groups are done, so below only group 2 and tasks 3.3a, 5.4, 7.3, 7.5, 8.5, 8.7, 9.1 to 9.6 and 10.1 are ticked for it. Tasks 3.3, 3.4 and 5.3 are ticked only because they are struck. It also writes comments and sends a whole review. That is the change `write-review`, which has its own tasks. After new commits it shows what is new since the last review, and what happened to each question. That is the change `return-to-review`, also with its own tasks. "Read only" is therefore not true for this version: it writes to GitLab, but only after an action of the user that says so. Searching on the page with Cmd+F is the change `find-on-page`, also with its own tasks.

What is there, and what each task still needs:

- **3.1, 3.2**: the three parts, the typed functions and the blocks on navigation and network are there. Missing: a test for a message from an unknown sender, and for a local file link.
- **3.3, 3.4 and 5.3**: struck. The change `remove-glab` replaces them: cairn talks to GitLab only with its own login, on gitlab.com for now.
- **3.3a**: done. The real sign-in on gitlab.com worked on 17 December 2026.
- **3.5, 3.6**: all pages or a clear failure, and storage in SQLite. Missing: showing a list that is partly there, settings, and tests for a stop during a refresh and for the 21st merge request.
- **4.1, 4.5**: tokens become CSS for the dark theme, and there is a list of keys. The quick check tests named values and contrast in three palettes. The app still needs light and OLED.
- **5.1 to 5.5**: open by link, recent, signing in, refresh, looking for news every 30 seconds, and stored versions. A link to a comment opens the file of that comment, not the conversation. Missing: the number of viewed files in the recent list.
- **6.1, 6.2, 6.4**: the description, the reading order below it, and all comments. Missing: the code around a thread, and a test for a merge request without a description.
- **7.1, 7.4**: the order of the description or the fixed order, with levels, reasons and open threads, and the place in every Markdown file and code file. Missing: test files in a quieter color. The tree is done by `folder-view`.
- **8.1 to 8.4, 8.6**: pages, diagrams, pictures, changes and threads. Missing: other themes, and one test for each scenario.
- **8.5, 8.7**: done. A spec file of a change is compared with the current spec, paths open in cairn, and going back returns to the same position. A code file that is not changed opens as one block of code. The reasons of the reading order stand at their own lines there too, and a file outside the merge request cannot be marked as viewed.
- **9.1 to 9.6**: done. Code files with both layouts, more lines, threads, and files without a useful diff. The reasons of the reading order stand above their lines, also for lines that did not change. A reason about lines that do not exist stands above the file. `tests/code.spec.ts` and "Attention lines in code" in `tests/reading-order.spec.ts` have a test for each scenario.
- **9.7**: the same line after another layout and a restart is tested. Missing: reading a change with VoiceOver.
- **7.5 and 10.1**: the offline test reopens each of nine scrollable files with exactly two marks. On short pages the offline notice can still move the text.

Done: group 2 and tasks 3.3a, 5.4, 7.3, 7.5, 8.5, 8.7, 9.1 to 9.6 and 10.1. The skill of `reading-order-skill` is in `skills/reading-order/`.

The app can also be opened from the Dock as `cairn.app`. That is the change `mac-app`.

Not started: tasks 3.7, 6.3, 6.5, 7.2 and 10.2 to 10.4. The checks in the running app at the end of each group are still open, except those of groups 2 and 7.

## 1. Prototype: return to the same sentence

This code may be thrown away. Use two local files and no GitLab.

- [x] 1.1 Start an Electron window with React, built by Vite, with the sandbox on. Verify that Playwright opens it, clicks and takes a screenshot.
- [x] 1.2 Show a Markdown file with line numbers on each block and a Mermaid diagram that loads late. Verify that a sentence below the diagram reports its line and text offset.
- [x] 1.3 Show a code diff with `@pierre/diffs`: both layouts, wrapped lines, and two threads below lines 36 to 44. Verify with a test that both threads are visible in both layouts.
- [x] 1.4 Save and restore a `ReadingPlace`. Verify that a sentence and a wrapped code line return within 2 pixels after a restart, without internet.
- [ ] 1.5 Use the diff with only the keyboard and with VoiceOver. Verify that one Tab enters the diff, the arrow keys move by line, and a changed line is announced as added or removed.
  - The keyboard part passed in a test. The names of the lines are right in the accessibility tree. **Only the check with VoiceOver itself is open, and it needs a person:**
    1. Run `npm start` in `prototype/` and open `src/quote-service.ts`.
    2. Turn on VoiceOver with Cmd+F5.
    3. Click the Layout button until it says inline, then press Tab once. The focus is now in the diff.
    4. Press the down arrow and stop at both lines with number 3. Listen for "Removed, old line 3" and "Added, line 3".
    5. Press Shift+Tab, switch the layout to side by side, and press Tab. Listen again. The left and right arrows switch sides.
    6. Press Tab and listen for "Open thread".
    7. Turn off VoiceOver with Cmd+F5. Tick this task if each changed line was read as added or removed.
- [x] 1.6 Measure start time, memory, and scrolling in a diff of 50,000 lines. Verify that the numbers are written in `design.md`.
- [x] 1.7 Check in the running app: go from sentence to code and back ten times, and restart each time. Verify that the place is never lost, and write down the choice to continue with Electron and `@pierre/diffs` or not.

## 2. Reading order

These are plain functions in `shared/` and need no GitLab. `reading-order-skill` can start as soon as 2.1 passes, so it can be tested with the real parser.

- [x] 2.1 Read the block. Verify "Order from the description" and "Format of the block" with one test per scenario.
- [x] 2.2 Make an order without a block. Verify "Order without a block" with one test per scenario.
- [x] 2.3 Calculate the fingerprint of a file. Verify with tests that a rebase keeps it and a changed line does not.
- [x] 2.4 Compare the commit in the block with the commits of the merge request. Verify "Outdated order" for a newer commit and for a commit that is gone.
- [x] 2.5 Check in the running app: the window from group 1 shows the order, levels, reasons and skipped steps of a sample description.

## 3. Window, storage and GitLab

- [ ] 3.1 Create the folders, the three Vite builds and the typed functions between the parts. Verify that a test refuses a message from an unknown sender.
- [ ] 3.2 Block navigation, new windows and network access in the renderer. Verify with tests that a script, a local file link and an outside request are refused.
- [x] ~~3.3 Run `glab` with a fixed host and GET, and read its headers and errors. Verify "Read only": the fake `glab` fails on every other method, and the token is in no log.~~ Struck: the change `remove-glab` replaces this task, because cairn no longer uses `glab`.
- [x] 3.3a Sign in to gitlab.com with OAuth and PKCE, and store the tokens encrypted. Verify with a fake server: a good login, a wrong `state`, a refusal, a timeout, a port in use, one refresh for six requests, an expired refresh and signing out. No token is in the renderer, the log or a stored file. Then sign in once on the real gitlab.com.
- [x] ~~3.4 Find `glab` when cairn starts from the Finder. Verify with an empty `PATH`, and with a missing `glab`.~~ Struck: the change `remove-glab` replaces this task, because cairn no longer uses `glab`.
- [ ] 3.5 Fetch all pages of a list and mark what is missing. Verify with tests for three pages, a failed second page, and a wait after too many requests.
- [ ] 3.6 Store content, progress and settings in SQLite. Verify that a stop during a refresh keeps the old version, and that the 21st merge request removes only the oldest content.
- [ ] 3.7 Measure fetching a merge request with 87 files. Verify that the time is written in `design.md`.
- [ ] 3.8 Check in the running app: open a merge request from the fake GitLab, restart without it, and see the stored title and time.

## 4. Design tokens and the frame of the app

- [ ] 4.1 Add `design/tokens.json` and turn it into CSS, Shiki and Mermaid colors. Verify "Design tokens": a loose color, an unknown token and a missing theme value each fail with file and line or token name.
- [ ] 4.2 Check the contrast of all pairs that are used together. Verify "Readable contrast", also for marked words in a diff.
- [ ] 4.3 Add the three themes and three text sizes. Verify "Three themes" and "Text size" in a window of 1440 pixels wide.
- [ ] 4.4 Build the header, tabs, buttons, labels and banners from the design system. Verify that each can be reached with Tab and shows focus.
- [ ] 4.5 Add the shortcuts and the list of keys. Verify "Keyboard", including typing in a text field.
- [ ] 4.6 Check in the running app: switch theme and text size, restart, and see the same choice without a flash of another theme.

## 5. Start screen and connection

- [ ] 5.1 Read a pasted link. Verify "Open by link" with one test per scenario, including a link to a comment.
- [ ] 5.2 List recent merge requests. Verify "Recently opened" with the same number in two projects.
- [x] ~~5.3 Show what to do without a login, with an expired login and without `glab`. Verify "Sign in" with one test per scenario: the link stays in the field.~~ Struck: the change `remove-glab` replaces this task, because cairn no longer uses `glab`.
- [x] 5.4 Look for news every 30 seconds while the window can be seen, and refresh on opening and on request. Verify "Refresh" with one test per scenario and a clock that the test moves. Then once for real: a comment and a commit in a test project come in by themselves.
  - Done on 17 December 2026: `tests/watch.spec.ts` has a test for each scenario. In a test project, a comment, an answer with resolve and a commit came in within 32 seconds, while a field with text kept its place and focus. Three quiet minutes cost 12 GET requests, so an hour costs 240.
- [ ] 5.5 Show an old version when GitLab does not answer. Verify "Connection problems" with one test per scenario.
- [ ] 5.6 Check in the running app: open a link, lose the connection, restart, and continue to read the stored parts.
- [x] 5.7 Show the reading progress of each recent merge request. Verify "Reading progress", also after a restart.

## 6. Conversation

- [ ] 6.1 Build the Markdown view for descriptions and comments: headings, lists, tables, code and links. Verify that raw HTML is shown as plain text and that no script runs.
- [ ] 6.2 Show the description, without its reading order block. Verify "Description comes first".
- [ ] 6.3 Show the state and all blockers. Verify "State of the merge request", also while GitLab is still checking.
- [ ] 6.4 Show all threads with the code around them. Verify "All comments are visible": several pages, resolved threads and authors without a picture.
- [ ] 6.5 Show reviewers and the pipeline by stage. Verify "Reviewers" and "Pipeline by stage".
- [ ] 6.6 Check in the running app: read the sample conversation with only the keyboard and with VoiceOver, in all themes.
- [x] 6.7 Show a failed pipeline at the top, next to the branches. Verify "Failed pipeline in the status bar" (moved from the top to the status bar by `app-frame`). Which job failed comes with 6.5.

## 7. File list and your place

- [ ] 7.1 Show the order and the file tree. Verify "Four levels" and "File tree", including long paths and open threads.
  The file tree is done by the change `folder-view`: its "File tree" view replaces the tree here. The order part of this task stays open.
- [ ] 7.2 Group more than 50 files. Verify "Large merge requests" with 87 files.
- [x] 7.3 Mark files as viewed and go to the next one. Verify "Viewed files" with one test per scenario, including an incomplete list.
- [ ] 7.4 Save the reading place and go back to it. Verify "Return to the same place" with one test per scenario, using plain text for the file.
- [x] 7.5 Check in the running app: view two of nine files, restart, and continue at the same line with exactly two marks.
- [x] 7.6 Hide the file list in a narrow window. Verify "Narrow window" at 900 and 1440 pixels wide.

## 8. Markdown files

- [ ] 8.1 Show a whole Markdown file. Verify "Rendered page" for common Markdown, wide tables, front matter and a deleted file.
- [ ] 8.2 Draw Mermaid in its own sandboxed frame and show the result as an image. Verify with a broken diagram, a script in a label, a huge diagram and all themes.
- [ ] 8.3 Load pictures from the repository, and ask before loading others. Verify that no outside request happens before the click.
- [ ] 8.4 Compare two versions by block and by word. Verify "Changes in the margin" with one test per scenario.
- [x] 8.5 Compare an OpenSpec change with the current spec. Verify "Compare an OpenSpec change" with one test per scenario.
- [ ] 8.6 Show threads beside their blocks. Verify "Comments beside the text": two threads at one block, one thread on several blocks, and a narrow window.
- [x] 8.7 Make paths clickable and go back. Verify "Follow paths" with one test per scenario.
- [ ] 8.8 Check in the running app: stop at a sentence below a diagram, open a path, go back and restart. Verify the same sentence at the same height, and read the page with VoiceOver.

## 9. Code files

- [x] 9.1 Build `CodeDiff` on the diff of GitLab. Verify "Diff with marked words" for a changed line, an unknown language and a long line.
- [x] 9.2 Add both layouts. Verify "Two layouts" at 1000 and 1440 pixels wide.
- [x] 9.3 Show more lines around a change. Verify "More lines around a change": the text on screen does not move.
- [x] 9.4 Show reasons at their lines. Verify "Attention lines", also for lines that did not change.
- [x] 9.5 Show threads below their lines. Verify "Comments in the diff": several lines, several threads on one line, resolved and outdated.
- [x] 9.6 Handle files without a useful diff. Verify "Files without a useful diff" with one test per scenario.
- [ ] 9.7 Check in the running app: stop at a wrapped line, switch the layout and restart. Verify the same line, and read a change with VoiceOver.

## 10. The whole review

- [x] 10.1 Review nine files and stop at every file, with the fake GitLab turned off after each restart. Verify that the place is right nine times and no unviewed file is marked.
- [ ] 10.2 Repeat with 87 files. Verify that start time, memory and scrolling stay within the limits from group 1.
- [ ] 10.3 Try to run code, open a local file and send the token away from a description, comment, Markdown file and diagram. Verify that each attempt fails.
- [ ] 10.4 Read one real merge request with a real login. Verify that cairn sends only GET requests and that the content is the same as in GitLab. Write down every difference.
