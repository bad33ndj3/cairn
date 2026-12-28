# Spec Delta

## ADDED Requirements

### Requirement: What stays on this computer
Settings SHALL say in the part Accounts that the code of the last merge requests stays on this computer after signing out. Each account that cairn knows SHALL have a button there to remove everything of it, also when it is signed out.

#### Scenario: Words about what stays
- **WHEN** the user opens Settings
- **THEN** the part Accounts says that the code of the last merge requests stays on this computer after signing out

#### Scenario: Removal fails
- **WHEN** cairn cannot remove an account
- **THEN** the page says what went wrong, also when cairn cannot read that account anymore and its row is gone
