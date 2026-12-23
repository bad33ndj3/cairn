# Design

## Context

- `src/main/gitlab.ts` reads GitLab with `get` and `list` (all pages). It already reads the commits of a merge request, without the author.
- The header of package 4 has `nav.tabs` in `src/renderer/Review.tsx` with Conversation and Files. A page is `{ path, target, … }`: no path is the conversation.
- The renderer has no network access. Every GitLab call goes through the preload API to main.

## GitLab calls (checked)

All are GET, with the login of the user.

| What | Path | Docs |
| --- | --- | --- |
| Pipelines of a merge request, newest first | `projects/:id/merge_requests/:iid/pipelines` | https://docs.gitlab.com/api/merge_requests/#list-merge-request-pipelines |
| One pipeline, for its `duration` | `projects/:id/pipelines/:pipeline_id` | https://docs.gitlab.com/api/pipelines/#get-a-single-pipeline |
| Jobs of a pipeline, without retried ones | `projects/:id/pipelines/:pipeline_id/jobs` | https://docs.gitlab.com/api/jobs/#list-pipeline-jobs |
| Log of a job, as plain text | `projects/:id/jobs/:job_id/trace` | https://docs.gitlab.com/api/jobs/#get-a-log-file |
| Diff of one commit | `projects/:id/repository/commits/:sha/diff` | https://docs.gitlab.com/api/commits/#get-the-diff-of-a-commit |
| Commits of a merge request (`author_name`) | `projects/:id/merge_requests/:iid/commits` | https://docs.gitlab.com/api/merge_requests/#get-single-merge-request-commits |

The list of pipelines of a merge request has no duration and no stages. So cairn asks for each of the first 50 pipelines on its own, with its jobs: two small calls per pipeline, at most six at once (the limit in `gitlab.ts`). A job has `stage`, `status`, `allow_failure`, `duration` and `started_at`. The order of stages is not in the answer: cairn takes the order of the first job of each stage, by job id, as GitLab makes the jobs of a stage after those of the stage before.

## Decisions

### 1. A log a page at a time, the end first

A log can be megabytes. Main reads it once (at most the last 20 MB), turns it into lines, and sends the screen the last 500. "Show 500 earlier lines" asks main for the 500 before; main answers from the copy of the last read, so it does not read the log again. Choosing a job reads it fresh. The screen keeps the line that was on top in place when earlier lines come in.

### 2. A log is text

GitLab writes colour codes and section marks (`section_start:…`) into a log. `readLog()` in `src/shared/pipelines.ts` takes them out and keeps red and green as a tone of the line. A carriage return overwrote the line before it, as in a terminal. Each line is a text node in React; nothing in a log becomes HTML.

### 3. A job that has not run

A job without `started_at` has no log. `notRun()` gives one sentence per status: manual ("starts by hand"), skipped, canceled before it started, scheduled, waiting for a runner, waiting for a resource, or waiting for an earlier stage. cairn does not ask GitLab for its log.

### 4. Read only: no Retry, Show changes opens GitLab

The design shows "Retry failed jobs" and "Show changes". Retry writes to GitLab, and this package only reads (BUILD.md: "Read only"; D5 lists the actions that may write, and Retry is not one). cairn shows "Open in GitLab" there. "Show changes" needs a view of one commit that cairn does not have; the commit opens in GitLab. The files under a commit do open in cairn.

### 5. Counts on the tabs

The tab counts need the list of commits and of pipelines. Both come after the page, in the background, like "what is new since your review". Without them, the tab shows no number. They are read again for a new version, and pipelines also when the state of the newest pipeline changes (a look sees that). Offline, the tabs say what failed, with Try again.

### 6. The status bar

"Pipeline failed" in the status bar opens the Pipelines tab, where the failed job is open. Before, it opened GitLab.
