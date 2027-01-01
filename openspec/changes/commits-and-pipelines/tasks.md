# Tasks

Names between quotes are requirements or scenarios in `specs/`. Window tests go in `tests/commits-and-pipelines.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: a large log

- [x] 1.1 `readLog()`, `logSlice()` and `notRun()` in `src/shared/pipelines.ts`, and the paging in `src/main/logs.ts`. Verify with `npm run test:rules`.
- [x] 1.2 The log on screen, the end first, with "Show 500 earlier lines". Verify "A log of 10,000 lines" and "A log is text".

## 2. GitLab and the fake

- [x] 2.1 The reads in `src/main/gitlab.ts`, through `main.ts` and the preload. Check each path against the GitLab docs (design.md).
- [x] 2.2 The fake GitLab answers them, with 15 pipelines and a log of 10,000 lines.

## 3. The tabs

- [x] 3.1 Commits and Pipelines in `nav.tabs`, with counts. Verify "Tabs for commits and pipelines".
- [x] 3.2 The Commits tab. Verify "Commits by day" and "A file of a commit".
- [x] 3.3 The Pipelines tab. Verify "15 pipelines", "Choose a pipeline", "A job that has not run" and "Nothing is written".
- [x] 3.4 Problems. Verify "GitLab does not answer".
- [x] 3.5 "Pipeline failed" in the status bar. Verify "From the status bar".
- [x] 3.6 Add the rows to the feature map of verify-cairn, with their page.
- [x] 3.7 Ask the commits again after another target branch. Verify "Commits after another target branch" in `tests/commits-and-pipelines.spec.ts`, and for the reading order in `src/main/reviews.test.ts` ("Outdated order").

## 4. Check in the running app

- [x] 4.1 Screenshots with `verify-cairn` of the Commits tab, the list of 15 pipelines, a pipeline with a job that has not run, and a job log. Verify that nothing overlaps and no text is hard to read.
