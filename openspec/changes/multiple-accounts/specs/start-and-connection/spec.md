# Spec Delta

## MODIFIED Requirements

### Requirement: Sign in
The system SHALL have its own login on gitlab.com for each account, which the user gives in the browser. It SHALL talk to GitLab only with these logins, and SHALL NOT start another program for it. It SHALL NOT show a token, write it to a log, or store it as plain text.

#### Scenario: Sign in on gitlab.com
- **WHEN** the user chooses to sign in and allows cairn in the browser
- **THEN** cairn can read and comment on gitlab.com, also after a restart

#### Scenario: Sign-in that does not finish
- **WHEN** the user refuses, stops or waits too long, or when an answer does not belong to this sign-in
- **THEN** no token of this sign-in is stored, and an account that was signed in before stays signed in
- **AND** the system says why and lets the user try again

#### Scenario: Not signed in on gitlab.com
- **WHEN** the link points to gitlab.com and no account is signed in
- **THEN** the system offers to sign in, and opens the merge request after that
- **AND** the pasted link stays in the field

#### Scenario: Login expired
- **WHEN** GitLab no longer accepts the login while the user is reading or writing
- **THEN** the open page stays readable, text that was not sent stays, and the system asks the user to sign in again

#### Scenario: No safe place for the login
- **WHEN** the computer cannot encrypt the login
- **THEN** the login is not stored, and the system says that the user must sign in again next time

#### Scenario: Sign out
- **WHEN** the user signs out of an account
- **THEN** its login is removed from this computer and ended at GitLab
- **AND** the system says so when GitLab did not confirm this
- **AND** with no other account signed in, the start screen asks to connect again and says that the user is signed out

#### Scenario: GitLab sends the request elsewhere
- **WHEN** GitLab answers a request with a redirect to an address outside its API
- **THEN** the system does not follow it, and the login goes nowhere else
- **AND** the system says that GitLab sent it to another address

#### Scenario: No command line tool
- **WHEN** the computer has no GitLab command line tool, or has one with a login
- **THEN** cairn works the same, and no message asks to install or sign in to a command line tool
