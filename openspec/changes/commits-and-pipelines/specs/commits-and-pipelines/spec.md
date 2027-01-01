# Spec Delta

## Purpose

The commits and the pipelines of a merge request, inside the review. They answer what was pushed, and why a pipeline failed, without going to GitLab. Everything here only reads.

## ADDED Requirements

### Requirement: Tabs for commits and pipelines
The system SHALL show the tabs Commits and Pipelines after Conversation and Files, each with its count once GitLab gave it. The file list SHALL NOT show next to them.

#### Scenario: Counts on the tabs
- **WHEN** a merge request has 3 commits and 15 pipelines
- **THEN** the tabs say "Commits 3" and "Pipelines 15"
- **AND** choosing Conversation or Files goes back to that part

### Requirement: Commits
The system SHALL list every commit of the merge request, newest first, grouped by day. A row SHALL show the author, the title, when it was written, the added and removed lines, the short commit id with a button that copies the full id, and the files the commit changed with their place in the reading order.

#### Scenario: Commits by day
- **WHEN** the user opens the Commits tab of a merge request with 3 commits, one of them from yesterday
- **THEN** the commits show under "Today" and "Yesterday", newest first, each with "Sam authored" and its short id
- **AND** the copy button puts the full id on the clipboard

#### Scenario: Commits after another target branch
- **WHEN** the merge request goes to another target branch that already has one of its commits, and nobody pushes
- **THEN** the tab counts and lists only the commits that the merge request has now

#### Scenario: A file of a commit
- **WHEN** the user chooses a file under a commit, and the merge request changes that file
- **THEN** the file opens in the Files tab

### Requirement: Pipelines
The system SHALL show the newest pipeline with its stages and jobs, the log of its first failed job, and below it all pipelines of the merge request with a count per status. Each row SHALL show the status, the number, where it came from, the commit, one icon per stage, the duration and when it started.

#### Scenario: 15 pipelines
- **WHEN** a merge request has 15 pipelines, 8 of them failed
- **THEN** "All pipelines" shows 15 rows and "7 passed · 8 failed"
- **AND** the newest pipeline is on top with its 4 stages, and its failed job lint is open with its log

#### Scenario: Choose a pipeline
- **WHEN** the user chooses an older pipeline in the list
- **THEN** that pipeline shows on top with its own stages and jobs
- **AND** its row in the list has a short bar in the accent colour before it, and no fill

#### Scenario: Choose pipeline 51

- **WHEN** the user chooses a pipeline beyond the first 50
- **THEN** cairn asks for its jobs and shows them

#### Scenario: Refresh the same pipeline

- **WHEN** the user refreshes and the pipeline still has the same status on the same commit
- **THEN** cairn reads the pipelines, jobs and open log again
- **AND** while a pipeline runs in the open Pipelines tab, each background check does the same

#### Scenario: Only successful jobs count as passed

- **WHEN** any job was canceled, skipped, manual or failed but allowed to fail
- **THEN** cairn shows the job counts by outcome and identifies allowed failures without saying every job passed

### Requirement: A job that has not run
The system SHALL say why a job has no log when it never started, and SHALL NOT ask GitLab for its log.

#### Scenario: A manual job
- **WHEN** the user chooses the job review-app, which starts by hand and has not run
- **THEN** it says "This job starts by hand. It has not run yet."
- **AND** cairn did not ask GitLab for the log of that job

### Requirement: Job log
The system SHALL show a job log as plain text, the end first, at most 500 lines at a time, and SHALL add the 500 lines before on request.

#### Scenario: A log of 10,000 lines
- **WHEN** the user chooses a job with a log of 10,000 lines
- **THEN** its last line shows at once, at the bottom of the log, and at most 500 lines are on the screen
- **AND** "Show 500 earlier lines" adds the 500 lines before, and the line that was on top stays in place

#### Scenario: A log over 20 MB

- **WHEN** a job sends more than 20 MB
- **THEN** cairn keeps the last 20 MB as they arrive, drops the incomplete first line and says the start was cut

#### Scenario: A log is text
- **WHEN** a log has colour codes, section marks and text that looks like HTML
- **THEN** the colour codes and marks do not show, an error line is red, and the HTML shows as the characters it is

### Requirement: Read only
The system SHALL only read commits, pipelines, jobs and logs. Nothing in these tabs SHALL write to GitLab.

#### Scenario: Nothing is written
- **WHEN** the user opens both tabs, chooses pipelines and jobs and reads logs
- **THEN** GitLab got no request other than GET

### Requirement: Problems
The system SHALL say in the tab when GitLab does not give the commits, the pipelines or a log, keep the rest of the review working, and offer Try again.

#### Scenario: Commits refused after a push

- **WHEN** the user switches to a new version and GitLab refuses the commits
- **THEN** the old count and list disappear and the Commits tab offers Try again

#### Scenario: GitLab does not answer
- **WHEN** GitLab fails the list of pipelines
- **THEN** the Pipelines tab says that cairn could not get the pipelines, with Try again
- **AND** after Try again the 15 pipelines show

### Requirement: Failed pipeline in the status bar
The system SHALL open the Pipelines tab from "Pipeline failed" in the status bar.

#### Scenario: From the status bar
- **WHEN** the newest pipeline failed and the user presses "Pipeline failed" in the status bar
- **THEN** the Pipelines tab opens, with the failed job and its log
