# Design

## The merge facts come from the merge request and its approvals

The snapshot already asks `GET /projects/:id/merge_requests/:iid` and `GET …/approvals`. The first has `detailed_merge_status`, `has_conflicts` and `blocking_discussions_resolved` ([GitLab: get a single merge request](https://docs.gitlab.com/api/merge_requests/#get-single-mr)). The second has `approvals_required`, `approvals_left` and `approved_by` ([GitLab: merge request approvals](https://docs.gitlab.com/api/merge_request_approvals/)). Both answers are read once; the approvals promise is shared by the standing of the user and the Checks card. When the approvals answer fails, the card says less but the rest works.

`detailed_merge_status` names one reason only ([list of values](https://docs.gitlab.com/api/merge_requests/#merge-status)). So the rule also looks at the pipeline, `has_conflicts`, the draft flag and the approvals left, as the list of package 3 does.

## One reason, in the order of RULES.md

RULES.md orders: Ready to merge, Pipeline failed, Conflict, Waiting for approval, Open threads, Pipeline running, Draft. "Behind" is not in that list. It goes right after Conflict: both are about the branch, and a rebase fixes both. `mergeable` is ready, whatever else is known. `unchecked`, `checking`, `preparing` and an empty status say "Checking if it can be merged". Other values of GitLab say "Not ready to merge" with a plain reason.

## Merge facts belong to the latest version

The files, the description and the pipeline belong to the version the user reads. Whether it can be merged is about the latest commit, so `merge` is carried over like the threads and the standing when a newer version arrives.

## The mark is not changed

The mark that tells a look that something changed does not include the merge status. GitLab moves it between `checking` and a value on every read, which would make every look fetch the whole snapshot. A new pipeline state, a note or a push changes the mark; Refresh always reads all.

## Finish review stays a popover

The dialog keeps `popover="auto"`, its id and its role, so the button, the key and the Search anything action keep working. CSS puts it in the middle with a `::backdrop`. The backdrop is `bg` at 60%, a token, not raw black.
