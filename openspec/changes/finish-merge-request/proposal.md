# Proposal

## Why

After the review, a merge request still has to be merged. A failed job, a conflict or a branch that is behind sends people back to GitLab. This change lets them finish the work in cairn.

## What Changes

- Merge, or let GitLab merge when all checks pass. Both ask for confirmation.
- Show what blocks merging, with the action that helps: rebase, mark as ready, or open the failed job.
- Read pipelines by stage, read a job log, and retry a job.
- Go from an error in a job log to the line in the file.
- Read the commits of a merge request.
- Edit your own description, switch between draft and ready, and ask for a new review.

This change is ready when a merge request with a failed job can go from red to merged without opening GitLab.

Build the parts in this order: merging, the failed job with its log and retry, your own merge request, and last the full lists of commits and pipelines.

Not in this change:

- Solving a conflict inside cairn. It gives the commands instead.
- Starting manual jobs, and changing pipeline variables.
- Creating or closing a merge request.

## Capabilities

### New Capabilities

- `merging`: what blocks merging, and merging itself.
- `pipelines`: stages, job logs, retry, and the way from an error to the code.
- `commits`: reading the commits.
- `own-merge-request`: what an author can do.

### Modified Capabilities

None.

## Impact

- Merging cannot be undone. cairn always asks for confirmation and merges only the commit that is on the screen.
- GitLab has what this needs: merging a fixed commit, merging when checks pass and cancelling that, rebase, job logs and retry. Sources: [merge requests](https://docs.gitlab.com/api/merge_requests/), [jobs](https://docs.gitlab.com/api/jobs/).
- A project with a merge train adds the merge request to the train instead of merging it directly.
