# Spec Delta

## Purpose

Lets a reviewer see how a merge request was built, when that helps to understand it.

## ADDED Requirements

### Requirement: List of commits
The system SHALL show all commits of the merge request, grouped by day, newest first.

#### Scenario: Read a commit
- **WHEN** the user opens a commit
- **THEN** its full message and its files are shown
- **AND** files that are in the reading order show their number

#### Scenario: State of the pipeline
- **WHEN** a pipeline ran on a commit
- **THEN** its state is shown at the commit

#### Scenario: Copy
- **WHEN** the user copies the id of a commit
- **THEN** the full id is copied

### Requirement: Changes of one commit
The system SHALL show the changes of one commit in the same views as the whole merge request.

#### Scenario: Show the changes
- **WHEN** the user chooses "Show changes" at a commit
- **THEN** Markdown opens as a rendered page and code as a diff, with only the changes of that commit
- **AND** the system says that this is one commit and offers the way back to all changes

#### Scenario: Viewed marks
- **WHEN** the user reads the changes of one commit
- **THEN** no file is marked as viewed, because only a part of it may be shown
