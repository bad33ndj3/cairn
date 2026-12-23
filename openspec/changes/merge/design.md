# Design

## The merge call and its `sha`

`PUT /projects/:id/merge_requests/:iid/merge` merges ([GitLab: merge a merge request](https://docs.gitlab.com/api/merge_requests/#merge-a-merge-request)). Its attributes include `sha` ("If present, then this SHA must match the HEAD of the source branch, otherwise the merge fails"), `squash`, `should_remove_source_branch` and `auto_merge` ("If true, the merge request merges when all checks pass"; it replaces `merge_when_pipeline_succeeds`, deprecated in GitLab 17.11). A `sha` that does not match gives 409 "SHA does not match HEAD of source branch". A merge request that cannot be merged gives 405, and one the user may not merge 401. The **check** line of BUILD.md holds.

cairn sends the head commit of the version on screen as `sha`. So even when a push lands after cairn asked GitLab, the merge fails instead of merging code the user did not read. A 409 shows as "There is a newer commit. Read it first."

## Ask first, then merge

The renderer only sends: the merge request, the head commit on screen, squash, delete branch, and whether it is Merge when ready. The main process reads the whole merge request again in the turn of that merge request (the same queue as sending comments), so nothing else runs between the look and the merge. When the head commit differs, it does not call GitLab's merge at all, and gives the newer version to the screen, which shows its usual "There is a newer version" bar. When the fresh facts say it cannot be merged now, it does not call merge either and says the one reason of the Checks card.

When GitLab does not answer the merge call, cairn reads the merge request again: merged (or set to merge when ready) counts as done; otherwise it says that GitLab did not answer and nothing changed.

## Which action shows

`mergeAction()` in `src/shared/merge.ts`: none when the merge request is not open, when GitLab says `user.can_merge` is false, or when GitLab already merges it by itself (`merge_when_pipeline_succeeds` or `auto_merge_enabled` on the merge request, [single merge request](https://docs.gitlab.com/api/merge_requests/#get-single-mr)). "Merge" when the verdict is ready. "Merge when ready" when the one reason is the running pipeline. Nothing for any other reason: GitLab would refuse, and the card already says why. When `can_merge` is missing (an older stored version), the button shows and GitLab decides.

## Squash and delete branch start from GitLab

The checkboxes start from `squash` and `force_remove_source_branch` of the merge request, which GitLab fills from the project defaults. When GitLab does not say, both start on, as drawn.

## The dialog is a popover

As Finish review: `popover="auto"`, in the middle, over a darker page, with Close. Opening it writes nothing. The Merge buttons in the Checks card are the only way to open it. The confirm button is off while the call runs and while a newer version waits.

## D5: the other actions open GitLab

Rebase (when behind), Mark as ready (own draft), Back to draft (own merge request in the header) and Edit (own description) open the merge request in the browser through the existing `openLink`. Their names end with "in GitLab", so a click that leaves cairn is no surprise.
