# Pending comments and finish review

## Sub-features

Add a private draft, inspect the pending list and submit a decision.

## How to get to it (user POV)

Choose worker.ts in the review sample. Click a line number, type, then Add to review. Open Finish review, enter a summary and choose Approve.

## Driving it with Playwright

Use `write(page, "One", 36)` and `write(page, "Two", 34)` in [review tests](../../../../tests/review.spec.ts). Inspect the pending badges and fake drafts. Capture `getByRole("dialog", { name: "Finish review" })` before choosing. Expect “You approved this”, two threads, the summary once, and no drafts or pending badges.

## Gotchas

Use the worker sample. Approval needs a reviewer other than the author. Run the entire review test file when changing retries or refusal handling. “Pipeline failed” in the status bar (`.status-bar`) needs `s.mr.head_pipeline = { status: 'failed' }` in the fake; a click opens the Pipelines tab (see [Commits and pipelines](commits-and-pipelines.md)). Finish review has a border; the next reading step is the only `.btn-primary`. With every file viewed and a decision sent, the card “Reading order” says the decision and has “Back to merge requests”: `.btn-primary`, or `.btn` beside Merge. New commits or a pending comment bring “Finish review” back there. For a lost answer about the summary, use `act: 'cut'` on `/notes`, wait for “It may have arrived”, set `s.cut = false` and click Refresh: the field is empty and “Your summary did arrive.” stands below it. `fake.retarget('release', files)` gives the merge request another target branch: the same head commit, with the changes in `files`. After it, the fake refuses to approve until `fake.push`, as GitLab does from 19.7.
