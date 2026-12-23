# Spec Delta

## Purpose

Lets a reviewer understand what a merge request is about and what was already said, without opening GitLab.

## ADDED Requirements

### Requirement: Description comes first
The system SHALL show the rendered description above all comments.

#### Scenario: Hidden reading order
- **WHEN** the description contains a reading order block
- **THEN** the block is left out of the rendered description
- **AND** the reading order is shown beside it

#### Scenario: Empty description
- **WHEN** the merge request has no description
- **THEN** the system says that there is no description, and the comments follow

### Requirement: State of the merge request
The system SHALL show whether the merge request is open, a draft, merged or closed, and what still blocks merging.

#### Scenario: Blocked
- **WHEN** GitLab reports a missing approval, failed pipeline, open thread, conflict or required rebase as a merge blocker
- **THEN** each of these reasons is named in words under the description

#### Scenario: Failed pipeline in the status bar
- **WHEN** the latest pipeline of the version on the screen failed
- **THEN** "Pipeline failed" stands in the status bar at the bottom of the window, before the user finishes the review
- **AND** it opens the pipelines in GitLab, and it is gone once a newer pipeline passes

#### Scenario: Discussion allowed to stay open
- **WHEN** a thread is open but GitLab allows merging with open threads
- **THEN** it counts as open and is absent from the list of blockers

#### Scenario: Status unavailable
- **WHEN** approval or pipeline information cannot be fetched
- **THEN** that status is shown as unavailable and the conversation stays readable

#### Scenario: Merged or closed
- **WHEN** the merge request is merged or closed
- **THEN** the system shows who did that and when, and the files can still be read

### Requirement: All comments are visible
The system SHALL show every comment thread of the merge request, with the name and picture of the author.

#### Scenario: Comment on a file
- **WHEN** a thread belongs to a line in a file
- **THEN** the file, the line and the code around it are shown with the thread
- **AND** the path opens that file at that line

#### Scenario: Resolved thread
- **WHEN** a thread is resolved
- **THEN** it is collapsed, and the user can open it

#### Scenario: Author without a picture
- **WHEN** the author has no picture or the picture does not load
- **THEN** the first letter of the name is shown instead

#### Scenario: More than one page of comments
- **WHEN** GitLab returns the threads in several pages
- **THEN** all pages are fetched and each unresolved, resolvable discussion counts once, regardless of its number of replies

### Requirement: Reviewers
The system SHALL show each reviewer with the state of their review, and say when the review of the user is needed.

#### Scenario: Your review is needed
- **WHEN** the user is a reviewer and did not approve yet
- **THEN** the text "Your review is needed" is shown at their name

### Requirement: Pipeline by stage
The system SHALL show the latest pipeline, grouped by stage.

#### Scenario: Failed job
- **WHEN** a job in the latest pipeline failed
- **THEN** its stage is open and the failed job is visible

#### Scenario: Many pipelines
- **WHEN** the merge request has more than one pipeline
- **THEN** only the latest one is shown, with the total number of pipelines

#### Scenario: No pipeline
- **WHEN** the merge request has no pipeline
- **THEN** the system says so
