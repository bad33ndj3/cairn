# Commits and pipelines

## Sub-features

Two tabs of a merge request after Conversation and Files, each with its count. Commits: every commit by day ("Today", "Yesterday", a date), newest first, with the author, title, age, added and removed lines, short id, a copy button, Open in GitLab, and the files it changed with their place in the reading order. Pipelines: the newest pipeline on top with its stages and jobs and the log of the first failed job; below "All pipelines" with a count line ("7 passed · 8 failed") and one row per pipeline. A job that never started says why instead of a log. A log shows its last 500 lines first; "Show 500 earlier lines" adds the page before. "Pipeline failed" in the status bar opens this tab. Nothing here writes. Rules: `src/shared/pipelines.ts`; paging of a log: `src/main/logs.ts`.

## How to get to it (user POV)

Open the parcel link and press Commits or Pipelines under the title. In Pipelines, press a job (lint, unit, review-app) to read its log, or a number such as #10461 in the list to see that pipeline on top.

## Driving it with Playwright

Fill the fake with `fifteenPipelines(state, lines)` from `tests/fake-gitlab.ts`: 15 pipelines on the commits of the merge request, the newest failed in lint, review-app manual, and a unit log of `lines` lines (10,000 by default). Push commits first with `fake.push(...)`; a commit's files are those of the version it made. The tabs are `header.top nav.tabs` buttons; the screens are `getByTestId('commits')` and `getByTestId('pipelines')`. A job button's name starts with its state ("failed lint 54s"). The log is `getByRole('log')` with `data-total`; each line is `.log-line`. Read `fake.log()` for `/trace` requests: a job that did not run has none.

## Gotchas

The tab counts come after the page, so wait for "Commits 3" before you count. The list of pipelines has no stages or duration in GitLab; cairn asks for each of the first 50 pipelines and its jobs, so icons and durations come a moment after the rows. A log is read again when a job is chosen; earlier pages come from that read.

A log over 20 MB keeps its end as chunks arrive. Run `npx vitest run src/main/logs.test.ts` for the oversized stream. A line can be a megabyte too: `longText()` in `tests/rule-load.ts` has the lines that ask the most of the patterns, and `npx vitest run src/shared/pipelines.test.ts` reads them.

For “Commits refused after a push”, refuse `merge_requests/12/commits` with 403. Show the newer version and check Try again in Commits.

“Choose pipeline 51” checks that an older row loads its jobs only when chosen.

“Refresh the same pipeline” changes a job duration and its log without changing the pipeline status.

“Only successful jobs count as passed” checks counts by outcome, including allowed failures, before a job is chosen.

“A running pipeline” advances the window clock by 30 seconds to check the open log without pressing Refresh.
