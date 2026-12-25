# Spec Delta

## ADDED Requirements

### Requirement: Recently opened while signed out
The system SHALL show the titles under "Recently opened" when the user is signed out, and SHALL leave out the project when there is no room for both.

#### Scenario: Recently opened while signed out
- **WHEN** the user signs out after opening a merge request
- **THEN** its title is not cut when it fits beside the number of viewed files and the last opened file

### Requirement: Not on this computer
The system SHALL say that a merge request is not on this computer when it has no stored version of it and GitLab does not answer.

#### Scenario: Never opened, and GitLab does not answer
- **WHEN** GitLab does not answer or has a server error, and the user opens !77 that this computer never stored
- **THEN** the message says what GitLab did, and "!77 is not on this computer. You can open it when GitLab answers again."
- **AND** a merge request that was opened before still opens
