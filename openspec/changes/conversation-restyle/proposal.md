# Proposal

## Why

The conversation tab shows the description in a card, the threads and the comments in one narrow column, and nothing about merging. A reviewer cannot see why a merge request cannot be merged yet without opening GitLab. Finish review opens as a small panel under its button, and when GitLab refuses one comment the conversation does not say so. The new design reads the description as a page, puts a Checks card beside it and makes Finish review a dialog in the middle with a warning about unread files.

## What Changes

- The description is a page to read: "Sam opened this 2 d ago", then the text at reading size (16 px, line height 1.6), at most 76 characters wide. No card around it.
- Threads and comments sit on cards in `bg-bar`. A pending comment has a "Pending" label in `accent`.
- A side column beside the text: the reading order card (how far you are and where to go on, without a list of files) and a new Checks card.
- The Checks card says "Ready to merge" or "Not ready to merge" with one reason, chosen in the order of RULES.md: pipeline failed, conflict, behind the target branch, waiting for approval, open threads, pipeline running, draft. Open, it lists the pipeline, approvals, open threads, the branch and draft, each with an icon and a word. It folds; the head and the reason stay visible. It only shows state: there is no Merge button yet.
- To know that, the snapshot of a merge request keeps what GitLab says about merging: `detailed_merge_status`, `has_conflicts`, `blocking_discussions_resolved`, and the approvals (`approvals_required`, `approvals_left`, `approved_by`). The approvals answer was already asked for; no new request.
- Finish review is a dialog in the middle of the window, over a darker page, with a Close button. It warns "3 files not viewed yet" whenever files are not viewed.
- A comment that GitLab refuses: in the dialog a card says "1 of 3 comments was not sent", why, that it is still pending and that the others are sent, with Try again. In the conversation a card says "1 comment was not sent", with links to the comments and a button that opens Finish review.

This change is ready when:

- a comment that GitLab refuses stays pending and can be sent again, with no second copy (window test);
- with two of three comments taken, the two leave the pending list and the third stays, in the dialog and in the conversation (window test);
- each of draft, behind, conflict, pipeline running and approvals missing gives exactly one reason in the Checks card, in the order of RULES.md (unit test of the order, window test of each);
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- Merge and Merge when ready (package 9, `merge`). The Checks card only shows the state.
- The "pushed 4 commits" line and the link to all pipelines: the Commits and Pipelines tabs come with package 10.
- Writing in a field that is always open ("Add a comment"): the button "Write a comment" stays, many flows depend on it.
- Sending pending comments one at a time. GitLab sends them in one call (`bulk_publish`); what it did not take is still there after it. The list shows the outcome per comment.
- A count of commits behind the target branch. GitLab only gives it on request with an extra field; the card says "behind main" without the number.

## Capabilities

### New Capabilities

- `conversation`: the description as a page, the side column with the Checks card, the Finish review dialog and comments that were not sent.

### Modified Capabilities

None. The scenario "Approve with unread files" of `finishing-a-review` (change `write-review`) keeps its meaning; the words of the warning change.

## Impact

- `src/renderer/Conversation.tsx`, `Finish.tsx`, new `Checks.tsx` and `conversation.css`. The conversation rules move from `style.css` to `conversation.css`.
- New rule file `src/shared/checks.ts` with unit tests.
- `src/main/gitlab.ts` and `Snapshot` in `src/shared/types.ts`: the optional field `merge`. An older stored snapshot has no `merge`; then the Checks card is not shown until the next read.
- `tests/fake-gitlab.ts`: the approvals answer has `approvals_required` and `approvals_left` (an optional `required` in the fake state).
- `tests/review.spec.ts`: the test "Approve with unread files" checks the new words.

## Open Questions

- Should the Checks card start folded? Advice: no. The design draws it open, and folded it already says the one reason. The fold is remembered while cairn runs.
- Should "1 comment was not sent" in the conversation try again by itself? Advice: no. Trying again sends the decision too, and that choice belongs in Finish review, so the card opens it.
