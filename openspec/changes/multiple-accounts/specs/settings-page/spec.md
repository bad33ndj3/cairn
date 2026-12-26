# Spec Delta

## MODIFIED Requirements

### Requirement: Account
The system SHALL show every account with its host, and SHALL say that cairn signs in with its own login in the browser. The user can check the connection of each account and add another account. A token is never shown.

#### Scenario: Check the connection
- **WHEN** the user chooses "Check connection" and GitLab answers
- **THEN** the page says that the connection works and the name of the signed-in user

#### Scenario: Connection fails
- **WHEN** the user chooses "Check connection" and GitLab does not answer, or the login ended
- **THEN** the page says what is wrong in the words cairn uses elsewhere, and nothing else changes

#### Scenario: Not signed in
- **WHEN** nobody is signed in
- **THEN** the account row says so and offers "Sign in with GitLab"

#### Scenario: Several accounts
- **WHEN** there are two accounts
- **THEN** each has its own row with its user name, host and state, and its own "Check connection" and "Sign out"
- **AND** an account whose login ended offers "Sign in again"

#### Scenario: Projects of one account
- **WHEN** there are two accounts
- **THEN** the projects part names the account on the start screen, and shows the projects of that account only
