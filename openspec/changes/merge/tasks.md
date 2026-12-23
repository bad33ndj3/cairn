# Tasks

Names between quotes are scenarios in `specs/`. A task is ticked only when everything in its verify line passes. Window tests go in `tests/merge.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: never merge unread code

- [x] 1.1 `merge()` in `src/main/gitlab.ts` with `sha`, `squash`, `should_remove_source_branch` and `auto_merge`, and `merge()` in `src/main/reviews.ts` that reads the merge request first. Verify "New commits between opening the Merge dialog and confirming".
- [x] 1.2 The fake GitLab answers the merge call: 409 for another `sha`, 405 when it cannot be merged. Verify "Merge after the dialog".

## 2. The rule

- [x] 2.1 `mergeAction()` and `mergeSentence()` in `src/shared/merge.ts`, and "Ready to merge" in `turnOf()`. Verify with `npm run test:rules`.

## 3. The screens

- [x] 3.1 Merge and Merge when ready in the Checks card, the dialog with squash and delete branch, the button off while the call runs. Verify "Merge after the dialog" and "Merge when ready".
- [x] 3.2 No Merge on a merged or closed merge request. Verify "Merged or closed".
- [x] 3.3 Rebase, Mark as ready, Back to draft and Edit open GitLab. Verify "Other actions open GitLab".
- [x] 3.4 Add the row "Merge" to the feature map of verify-cairn, with its page.

## 4. Check in the running app

- [x] 4.1 Screenshots with `verify-cairn` (oled, 1440 x 900) of the Checks card with Merge, the dialog, the newer-commit refusal, Merge when ready, and a merged merge request. Verify that nothing overlaps and no text is hard to read.
