# Spec Delta

## Purpose

Brings a reviewer or author from a failed pipeline to the cause in as few steps as possible.

## ADDED Requirements

### Requirement: Pipelines by stage
The system SHALL show the jobs of a pipeline grouped by stage, and all pipelines of the merge request in a list.

#### Scenario: Open the tab
- **WHEN** the user opens the Pipelines tab
- **THEN** the latest pipeline is open, and a failed job is opened first

#### Scenario: Older pipeline
- **WHEN** the user picks an older pipeline
- **THEN** its jobs are shown, and the system says that it is not the latest one

#### Scenario: Job that is allowed to fail
- **WHEN** a job failed and is allowed to fail
- **THEN** it is shown as a warning and not as the reason that the pipeline failed

#### Scenario: Child pipeline
- **WHEN** a job starts another pipeline
- **THEN** that pipeline is shown below it, with its own jobs

### Requirement: Job log
The system SHALL show the log of a job with its colors and line numbers.

#### Scenario: Failed job
- **WHEN** the user opens a failed job
- **THEN** the log opens at the first line that looks like an error, or else at the end

#### Scenario: Running job
- **WHEN** the job is still running
- **THEN** new lines are added, and the view does not move when the user has scrolled up

#### Scenario: No log
- **WHEN** GitLab has no log for the job
- **THEN** the system says so

#### Scenario: Very long log
- **WHEN** a log has more than 10,000 lines
- **THEN** the part around the error is shown first, and the user can load the rest

### Requirement: From error to code
The system SHALL link a file and line in a job log to that line in cairn, when the file exists in the commit of the pipeline.

#### Scenario: Error in a changed file
- **WHEN** the log names `internal/delivery/worker.go:43` and the merge request changes that file
- **THEN** the link shows the number of the file in the reading order and opens the diff at line 43

#### Scenario: File that is not changed
- **WHEN** the log names a file that the merge request does not change
- **THEN** that file opens, with the text that it is not changed

#### Scenario: Newer commit
- **WHEN** the pipeline ran on an older commit
- **THEN** the system says that the line may have moved

### Requirement: Retry
The system SHALL let the user retry a failed job when GitLab allows it.

#### Scenario: Retry a job
- **WHEN** the user retries a job
- **THEN** the new job is shown as running, and the old log can still be read

#### Scenario: Not allowed
- **WHEN** the user is not allowed to retry the job
- **THEN** there is no retry button
