# Spec Delta

## Purpose

Makes clear whether a merge request can be merged, what still has to happen, and merges it safely.

## ADDED Requirements

### Requirement: Action for each blocker
The system SHALL show an action with each reason that blocks merging, when cairn can help with it.

#### Scenario: Draft
- **WHEN** the merge request is a draft and the user is allowed to change it
- **THEN** "Mark as ready" is offered

#### Scenario: Behind the target branch
- **WHEN** the project requires a rebase and the branch is behind
- **THEN** the number of newer commits is shown and "Rebase" is offered

#### Scenario: Rebase fails
- **WHEN** GitLab cannot rebase the branch
- **THEN** the system shows the reason that GitLab gives

#### Scenario: Conflict
- **WHEN** there is a conflict
- **THEN** the files with a conflict are named when GitLab gives them, and the commands to solve it can be copied

#### Scenario: Failed job
- **WHEN** a failed pipeline blocks merging
- **THEN** the failed job can be opened from there

#### Scenario: Open threads
- **WHEN** open threads block merging
- **THEN** the first open thread can be opened from there

### Requirement: Merge
The system SHALL merge only after a confirmation that says what will happen.

#### Scenario: Confirmation
- **WHEN** the user chooses "Merge"
- **THEN** the system asks "Merge !1198 into main?" and says whether commits are squashed and whether the branch is deleted
- **AND** nothing happens until the user confirms

#### Scenario: Options of the project
- **WHEN** the project always or never squashes commits
- **THEN** that option is fixed and the system says that the project decides this

#### Scenario: New commit before merging
- **WHEN** the branch has a commit that the user has not seen on the screen
- **THEN** nothing is merged, and the system offers to show the newer version

#### Scenario: Pending comments
- **WHEN** the user merges and still has pending comments
- **THEN** the confirmation names the number of comments that were not sent

#### Scenario: Not allowed
- **WHEN** the user is not allowed to merge
- **THEN** there is no merge button and the system says so

#### Scenario: Merged
- **WHEN** GitLab has merged it
- **THEN** the state becomes "Merged", and reading and commenting stay possible

#### Scenario: Answer from GitLab is missing
- **WHEN** the connection stops while merging
- **THEN** the system checks the state at GitLab before it offers to merge again

### Requirement: Merge when ready
The system SHALL let the user ask GitLab to merge when all checks pass, and take that back.

#### Scenario: Pipeline is running
- **WHEN** only a running pipeline blocks merging
- **THEN** "Merge when ready" is offered, with the same confirmation as merging

#### Scenario: Take it back
- **WHEN** merge when ready is on
- **THEN** the system says who turned it on and offers to cancel it

#### Scenario: Merge train
- **WHEN** the project uses a merge train
- **THEN** the confirmation says that the merge request joins the train
