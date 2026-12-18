# Spec Delta

## ADDED Requirements

### Requirement: Write only when asked
The system SHALL change something in GitLab only after an action of the user that says so.

#### Scenario: Only reading
- **WHEN** the user opens a merge request, reads its files and marks them as viewed
- **THEN** every request to GitLab is a read request

#### Scenario: Login that can only read
- **WHEN** the login of `glab` is not allowed to write
- **THEN** the user can still read, and the system says what is needed to comment

## REMOVED Requirements

### Requirement: Read only
**Reason**: With this change the user can comment and approve in cairn.
**Migration**: The requirement "Write only when asked" takes its place.
