# Proposal

## Why

A reviewer reads the files of a merge request in cairn, but has to go to GitLab to see its commits and why a pipeline failed. Today the review only shows the commits that are new since the last review, and the status bar says "Pipeline failed" with a link to GitLab. The new design gives the merge request two more tabs: Commits, and Pipelines with the list of pipelines, the stages and jobs of one pipeline, and the log of a job.

## What Changes

- Two tabs after Conversation and Files: Commits and Pipelines, each with its count.
- Commits: all commits of the merge request, newest first, grouped by day ("Today", "Yesterday", a date). Each row has the author, the title, when it was written, the added and removed lines, the short commit id with a copy button, and Open in GitLab. Below it the files the commit changed, with their place in the reading order. A file that the merge request changes opens in the Files tab.
- Pipelines: the newest pipeline on top with its status, number, commit, duration and age. Its stages side by side, each with its jobs. The first failed job is open, with its log. Below, "All pipelines" with a count, "7 passed · 8 failed", and one row per pipeline: status, number and where it came from, commit, one icon per stage, duration, and when it started. Choosing a number shows that pipeline on top.
- A job that has not run says so instead of a log, such as "This job starts by hand. It has not run yet."
- A job log is plain text. The end comes first, 500 lines at a time; "Show 500 earlier lines" adds the page before it. A log of 10,000 lines opens without freezing the window.
- "Pipeline failed" in the status bar opens the Pipelines tab instead of GitLab.
- Everything here only reads. Nothing writes to GitLab.

This change is ready when:

- 15 pipelines show in the list, with the right count line;
- a manual job says that it has not run, and cairn does not ask GitLab for its log;
- a log of 10,000 lines shows its last line at once, with at most 500 lines on the screen;
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- Retry failed jobs, Run a manual job, or any other button that writes. The design shows "Retry failed jobs"; cairn has Open in GitLab there (see design.md).
- "Show changes" of one commit inside cairn. cairn has no view of a single commit yet; the button opens the commit in GitLab.
- The pipeline filter and the commits in the side column (`lean="0"` on the build page).
- "Points to" a file and line from a job log (package 12, skipped).
- Bridge (trigger) jobs and child pipelines: GitLab lists them apart from the jobs.
- A log that keeps growing while a job runs. The log is read when the job is chosen.

## Capabilities

### New Capabilities

- `commits-and-pipelines`: the Commits and Pipelines tabs of a merge request.

### Modified Capabilities

None. The scenario "Counts" of the unarchived change `merge-request-header` says that no Commits or Pipelines tab shows. That was true until this change; the requirement "Tabs for commits and pipelines" here takes its place.

## Impact

- New GitLab reads in `src/main/gitlab.ts`: pipelines of a merge request, one pipeline, the jobs of a pipeline, the log of a job, the diff of a commit. The commits call gains the author name.
- New `src/main/logs.ts` (a page of a log at a time) and `src/shared/pipelines.ts` (words, stages, log lines), each with unit tests.
- New screens `src/renderer/Commits.tsx` and `src/renderer/Pipelines.tsx` with `pipelines.css`. Five new read-only calls in the preload API.
- The fake GitLab answers the new calls, with a fixture of 15 pipelines and a log of 10,000 lines.
- Nothing stored, no new dependency.

## Open Questions

- Should the Commits tab show what each commit changed inside cairn? Advice: later, as its own change. It needs a diff view per commit; the reading order is about the whole merge request.
- Should a running job's log follow along? Advice: not in the first release. A refresh of the review reads the pipelines again; choosing the job again reads its log.
