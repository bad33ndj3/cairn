# Spec Delta

## ADDED Requirements

### Requirement: Recently opened while signed out
The system SHALL show the titles under "Recently opened" when the user is signed out, and SHALL leave out the project when there is no room for both.

#### Scenario: Recently opened while signed out
- **WHEN** the user signs out after opening a merge request
- **THEN** its title is not cut when it fits beside the number of viewed files and the last opened file
