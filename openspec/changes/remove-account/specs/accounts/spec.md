# Spec Delta

## ADDED Requirements

### Requirement: Sign-out that GitLab did not hear
When cairn cannot read the login that it must end, the system SHALL say that GitLab was not told, and where the user can end the login.

#### Scenario: Login that cannot be read
- **WHEN** the user signs out, and the keychain does not give its login
- **THEN** the login on this computer is gone
- **AND** cairn says that GitLab was not told, or did not confirm it
