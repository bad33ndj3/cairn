# Spec Delta

## ADDED Requirements

### Requirement: One version at a time
The system SHALL treat the head commit and the base commit together as the version. It SHALL never show the files of one version as those of another.

#### Scenario: Viewed on the version before
- **WHEN** the target branch changed at the same head commit, and the user marks a file as viewed on the version before
- **THEN** the file with other changes is not viewed in the newer version

#### Scenario: Another target branch while cairn reads
- **WHEN** the target branch changes while the system reads the merge request
- **THEN** the system reads again, and shows the files that belong to the version it names
