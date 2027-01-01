# Spec Delta

## ADDED Requirements

### Requirement: Experiments
The system SHALL have a part "Experimental" on the settings page, where every choice is off until the user turns it on.

#### Scenario: Tabs for merge requests
- **WHEN** the user turns on "Tabs for merge requests"
- **THEN** it works at once, and it is still on after a restart

#### Scenario: Find the experiments
- **WHEN** the user types "experimental" in Search anything
- **THEN** "Settings: Experimental" goes to that part
