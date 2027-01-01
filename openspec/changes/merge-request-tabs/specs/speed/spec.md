# Spec Delta

## ADDED Requirements

### Requirement: Tabs cost nothing until they are used
The system SHALL keep only the merge request on the screen alive.

#### Scenario: Back to a tab
- **WHEN** the user goes back to a tab with 300 files and 500 threads
- **THEN** its text is there within 150 ms

#### Scenario: Five tabs
- **WHEN** five merge requests have a tab and the user reads one of them
- **THEN** cairn asks GitLab no more per minute than with one tab
