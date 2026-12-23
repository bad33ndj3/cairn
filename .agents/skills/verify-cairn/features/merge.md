# Merge

## Sub-features

Under the Checks card of the conversation: "Merge" (green) when it is ready to merge, "Merge when ready" when only the pipeline still runs, nothing for another reason, when GitLab says the user may not merge (`user.can_merge: false`), or when GitLab merges it by itself already ("GitLab merges it when the pipeline passes."). Both open the Merge dialog: "Merge !12 into main?", the title and the checks in one sentence, "Squash the commits into one", "Delete the branch retry-parcels", Merge now and Cancel. Only the dialog writes. Before it merges, cairn reads the merge request again: with another head commit it says "There is a newer commit. Read it first." and does not merge; GitLab gets the head commit on screen as `sha` (rule: `mergeAction()` in `src/shared/merge.ts`, guard: `merge()` in `src/main/reviews.ts`). Rebase, Mark as ready, Back to draft and Edit open GitLab in the browser (D5). On your own merge request the header says "Ready to merge".
 Until every file is viewed, Merge has only its edge (class `waits`) and a tooltip with the number of files left; it works the same. A merge request without files has the green Merge at once.
## How to get to it (user POV)

Open the parcel link of a merge request that is ready to merge. Click Merge under the Checks card, look at the dialog, click Merge now. The header then says "Merged. You can still read and comment."

## Driving it with Playwright

Make it ready on the fake: `Object.assign(s.mr, { detailed_merge_status: 'mergeable', head_pipeline: { status: 'success' } })`. The side column is `getByRole('complementary', { name: 'Reading and merging' })`; the dialog is `getByRole('dialog', { name: 'Merge this merge request' })`. Keep the merge call waiting with `s.hold = 'merge_requests/12/merge'` and wait until `run.oauth.api` has that path; a push then (`fake.push(...)`) makes GitLab answer 409. The merge calls are `fake.writes()` with method PUT and a path that ends in `/merge`. Catch browser links by replacing `shell.openExternal` in `app.evaluate`.

## Gotchas

The fake refuses the merge with 405 unless `detailed_merge_status` is `mergeable` (or `auto_merge` with a running pipeline). The button name "Merge" also matches "Merge requests" in the band with a loose regex: use `exact: true`. A look of the watch does not see a new merge status on its own: press Refresh.

Run `npm run test:app -- tests/merge.spec.ts -g "Target changed:"` to check a change of target without a push.
