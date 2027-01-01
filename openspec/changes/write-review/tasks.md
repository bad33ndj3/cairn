# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes.

Most of group 1 was built together with `read-merge-request`. The rules are tested in `src/shared/pending.test.ts` and `src/main/reviews.test.ts`. The app is tested in `tests/review.spec.ts`, `tests/code.spec.ts`, `tests/app.spec.ts`, `tests/diagram-parts.spec.ts` and `tests/login.spec.ts`.

## 1. Write at a place

- [x] 1.1 Start a thread on a line. Verify "Comment on a line" with one test per scenario.
- [x] 1.2 Start a thread on several lines. Verify "Comment on several lines" with one test per scenario.
- [x] 1.3 Start another thread in the same place. Verify "More than one thread in one place" with one test per scenario.
- [x] 1.4 Comment on blocks and on selected text of a page. Verify "Selected text", "Several blocks" and "Read it in GitLab".
- [x] 1.5 Comment on a part of a diagram. Verify "Part of a diagram".
  - `tests/diagram-parts.spec.ts`: a flowchart and a sequence diagram, the keyboard, a narrow window, the three themes, a hostile name, and a chart without parts. `src/shared/diagram.test.ts` checks what the frame sends. See decision 8 in `design.md`.
- [x] 1.6 Keep a comment that GitLab cannot place, and offer the whole file. Verify "Place that GitLab does not accept" with one test per scenario.
- [x] 1.7 Answer, resolve and reopen. Verify "Answer and resolve" with one test per scenario.
- [x] 1.8 Write a general comment. Verify "General comment".

## 2. Pending comments

- [x] 2.1 Find out by trying what GitLab does with drafts: refused places, answers, large files, and sending them. Verify that the facts are in `design.md`.
- [x] 2.2 Compare the drafts here with those in GitLab. Verify with a test for each row of the table in `design.md`.
- [x] 2.3 Add "Add to review" and the label "Pending", for threads, answers and general comments. Verify "Pending or sent" with one test per scenario.
- [x] 2.4 Keep text and pending comments. Verify "Text is never lost" with one test per scenario, also when a comment was deleted without a connection.
- [x] 2.5 Read the data of an older cairn. Verify with a test that text from before stays, and is not added to a review by itself.

## 3. Finish the review

- [x] 3.1 Show the list. Verify "List of pending comments" with one test per scenario.
- [x] 3.2 Offer the decisions, with a reason when one is not available. Verify "Decision" with one test per scenario.
- [x] 3.3 Approve only the commit on the screen. Verify "Approve what you have read" with one test per scenario, and a commit that arrives between the comments and the approval.
- [x] 3.4 Send everything. Verify "Send the review" with one test per scenario, and a stop of cairn while sending. `src/main/send-review.test.ts` has every write, in order.
- [x] 3.5 Write only when asked. Verify "Write only when asked" with one test per scenario.
- [x] 3.6 Keep Finish review out of the way of reading. Verify "Reading comes first".

## 4. Check in the running app

- [x] 4.1 Do a whole review in the test project: a thread on lines, a comment on a page, an answer, a changed comment, Approve, take it back, and Request changes. Verify by reading it back from GitLab.
- [ ] 4.2 Do a review on a merge request of somebody else, in a project with approval rules. Verify Approve, Request changes and the text about stopping the merge.
- [ ] 4.3 Do a whole review with only the keyboard and with VoiceOver. Verify that each pending comment and each reason is read.
