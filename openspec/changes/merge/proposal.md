# Proposal

## Why

cairn shows whether a merge request can be merged (the Checks card), but to merge it the user still opens GitLab. The design puts a Merge button in the Checks card, with a dialog that asks first and offers squash and delete branch, and Merge when ready while the pipeline runs. Merging writes to GitLab and cannot be undone, so it must never merge code that the user did not see, and never without a click in the dialog.

## What Changes

- The Checks card gets one action. "Merge" when it is ready to merge. "Merge when ready" when only the pipeline is still running. Nothing when another reason stops it, when the user may not merge (`user.can_merge` of GitLab), or when GitLab already merges it when the pipeline passes; then the card says so.
- Both buttons open a dialog: "Merge !12 into main?", the title and the checks in one sentence, "Squash the commits into one", "Delete the branch retry-parcels", and "This writes to GitLab and cannot be undone from cairn." Only "Merge now" (or "Merge when ready") in the dialog writes. Cancel and Close write nothing.
- Before it merges, cairn asks GitLab for the merge request again. When there is a newer commit than the one on screen, it does not merge: the dialog says "There is a newer commit. Read it first." It also sends that commit as `sha` with the merge, so a push between the look and the merge fails in GitLab too.
- The button in the dialog is off while the call runs.
- After the merge, the header says "Merged. You can still read and comment." and the Checks card and its button are gone.
- On the user's own merge request the header says "Ready to merge" when it is.
- D5: Rebase, Mark as ready, Back to draft and Edit do not write. They open the merge request in GitLab in the browser, with "in GitLab" in their name.
- The fake GitLab of the window tests answers the merge call as GitLab does.

This change is ready when:

- a merge goes out only after "Merge now" in the dialog, with the head commit on screen as `sha`, squash and delete branch as chosen (window test);
- the dialog button is off while GitLab answers (window test, with the merge call held);
- with a new commit between opening the dialog and confirming, nothing merges and the dialog says "There is a newer commit. Read it first." (window test, BUILD.md section 5);
- a merged and a closed merge request show the header, can still be read and commented on, and have no Merge (window test, BUILD.md section 5);
- Merge when ready sends `auto_merge` and the card then says it merges by itself (window test);
- which action shows is a rule with unit tests;
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- Rebase, Mark as ready, Back to draft, Edit and cancelling Merge when ready from cairn: they open GitLab (decision D5).
- The number of commits in "Squash 2 commits into one": the snapshot does not have the commit count without an extra call. The dialog says "Squash the commits into one".
- A squash commit message or merge commit message of its own: GitLab uses its template.
- Project settings that force or forbid squash: GitLab applies them whatever cairn sends.

## Capabilities

### New Capabilities

- `merging`: the Merge and Merge when ready actions, the confirmation dialog, and the guard against unread commits.

### Modified Capabilities

None. The Checks card of `conversation` keeps its head and reason; the actions come under it.

## Impact

- New rule file `src/shared/merge.ts` with unit tests; `src/shared/checks.ts` (`MergeFacts` gets `canMerge`, `autoMerge`, `squash`, `deleteBranch`); `src/shared/header.ts` ("Ready to merge").
- `src/main/gitlab.ts`: `merge()` with `PUT /projects/:id/merge_requests/:iid/merge`. `src/main/reviews.ts`: `merge()` asks first and merges in the turn of the merge request. `src/main/main.ts`, `check.ts`, `src/preload/preload.ts`, `CairnApi`.
- `src/renderer/Merge.tsx` (new), `Checks.tsx`, `Conversation.tsx`, `Review.tsx`, `conversation.css`.
- `tests/fake-gitlab.ts` answers the merge call. New `tests/merge.spec.ts`.

## Open Questions

- Should Merge show on someone else's merge request? Advice: yes, when GitLab says the user may merge. The design only draws it on your own, but reviewers who are maintainers merge too, and GitLab decides who may.
- Should the dialog remember squash and delete branch? Advice: no. It starts from what GitLab says for this merge request, and the design default is both on.
