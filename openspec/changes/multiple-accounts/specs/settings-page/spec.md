# Spec Delta

## MODIFIED Requirements

### Requirement: Account
The system SHALL show every account with its user name and its host, and SHALL say that cairn signs in with its own login in the browser. The user can check the connection of each account, sign out of it, and add another account. Settings SHALL be the only place to sign out. A token is never shown.

#### Scenario: Check the connection
- **WHEN** the user chooses "Check connection" and GitLab answers
- **THEN** the page says that the connection works and the name of the signed-in user

#### Scenario: Connection fails
- **WHEN** the user chooses "Check connection" and GitLab does not answer, or the login ended
- **THEN** the page says what is wrong in the words cairn uses elsewhere, and nothing else changes

#### Scenario: Not signed in
- **WHEN** nobody is signed in
- **THEN** the account row says so and offers "Sign in with GitLab", or "Sign in again" for an account that cairn knows
- **AND** the start screen says "You are signed out." after signing out, and "Your login on gitlab.com has ended." when the login ended by itself

#### Scenario: Several accounts
- **WHEN** there are two accounts
- **THEN** each has its own row with its user name, host and state, and its own "Check connection" and "Sign out"
- **AND** an account whose login ended, or that the user signed out, offers "Sign in again"

#### Scenario: Sign out with words
- **WHEN** the user looks for a way to sign out
- **THEN** each signed-in account has a button "Sign out" in its row, apart from its other button
- **AND** no other screen has a control that signs out

#### Scenario: Signing out fails
- **WHEN** cairn cannot end the login
- **THEN** the row says what went wrong, and still offers "Sign out" while the account is signed in

#### Scenario: Projects of one account
- **WHEN** there are two accounts
- **THEN** the projects part names the account on the start screen, and shows the projects of that account only
