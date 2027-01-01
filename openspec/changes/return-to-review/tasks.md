# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes.

The rules are tested in `src/shared/since.test.ts` and `src/main/since.test.ts`. The app is tested in `tests/return.spec.ts`, with one test for each scenario.

## 1. Find what is new

- [x] 1.1 Find out by trying what GitLab does with versions, a rebase, decisions and threads on old lines. Verify that the facts are in `design.md`.
- [x] 1.2 Find the last review. Verify with a test for each row of the first table in `design.md`, also after a restart.
- [x] 1.3 Compare the texts without the changes of the target branch. Verify "After a rebase" with a commit, without a commit, and when the target branch has a part of the changes.
- [x] 1.4 Say why when a version is gone. Verify "Old version is gone" with a version that is not in the list, that has no diffs, and that gives no answer.
- [x] 1.5 Ask nothing more while opening. Verify with a test that lists the requests.

## 2. Two views

- [x] 2.1 Show what is new. Verify "New since your review" with one test per scenario.
- [x] 2.2 Switch between the views, for code, Markdown and OpenSpec files. Verify "Two views of the changes" with one test per scenario.
- [x] 2.3 Comment in the view with new changes. Verify that GitLab gets the right line, that the comment stands there in both views, and that cairn says why an old line cannot have one.
- [x] 2.4 Keep the rest the same. Verify with a test that marks, the numbers of the order, pending comments and going back are right in both views.

## 3. Your questions

- [x] 3.1 Show what happened to the lines. Verify "What happened to your question" with one test per scenario, for code and Markdown.
- [x] 3.2 Go through the threads. Verify "Go through your threads" with one test per scenario, and that the thread stays on the screen while other cards grow.
- [x] 3.3 Look a few commits at a time, and let a click go first. Verify "Many commits since the question" and "Many threads to look up" in `src/main/line-history.test.ts`, `src/renderer/turns.test.ts`, `tests/return.spec.ts` and the line "coming back" in `tests/speed.spec.ts`.

## 4. Check in the running app

- [x] 4.1 Come back to a real merge request with a new commit and a rebase. Verify the new commit, the files, the old and new lines, and a comment, by reading it back from GitLab.
- [ ] 4.2 Come back to a merge request of somebody else with more commits. Verify that no unchanged file has to be read again.
- [ ] 4.3 Come back with only the keyboard and with VoiceOver. Verify that the news, the choice and the old lines are read.
