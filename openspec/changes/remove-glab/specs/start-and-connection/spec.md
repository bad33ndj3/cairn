# Spec Delta

## ADDED Requirements

### Requirement: Only gitlab.com for now
The system SHALL work only with merge requests on gitlab.com for now. For a link to another GitLab server it SHALL say so before any request goes out, and it SHALL keep what the user stored for that server.

#### Scenario: Link to another server
- **WHEN** the user pastes a link to a merge request on another host than gitlab.com
- **THEN** the system says that cairn works with gitlab.com only for now, and that other GitLab servers come later
- **AND** the pasted link stays in the field
- **AND** no request goes to that host or to gitlab.com for it

#### Scenario: Recent merge request on another server
- **WHEN** the recent list holds a merge request on another host, from an earlier version of cairn, and the user picks it
- **THEN** it stays in the list, and the system shows the same message

#### Scenario: Pending comments on another server
- **WHEN** a merge request on another host has comments that were never sent
- **THEN** their text stays on this computer, and nothing sends it

#### Scenario: Not signed in
- **WHEN** cairn has no login and the user pastes a link to another host
- **THEN** the system shows the gitlab.com-only message, not a request to sign in
- **AND** the "Sign in with GitLab" section of the start screen stays where it is

## MODIFIED Requirements

### Requirement: Sign in
The system SHALL have its own login on gitlab.com, which the user gives in the browser. It SHALL talk to GitLab only with this login, and SHALL NOT start another program for it. It SHALL NOT show a token, write it to a log, or store it as plain text.

#### Scenario: Sign in on gitlab.com
- **WHEN** the user chooses to sign in and allows cairn in the browser
- **THEN** cairn can read and comment on gitlab.com, also after a restart

#### Scenario: Sign-in that does not finish
- **WHEN** the user refuses, stops or waits too long, or when an answer does not belong to this sign-in
- **THEN** the user is not signed in and no token is stored
- **AND** the system says why and lets the user try again

#### Scenario: Not signed in on gitlab.com
- **WHEN** the link points to gitlab.com and cairn has no login
- **THEN** the system offers to sign in, and opens the merge request after that
- **AND** the pasted link stays in the field

#### Scenario: Login expired
- **WHEN** GitLab no longer accepts the login while the user is reading or writing
- **THEN** the open page stays readable, text that was not sent stays, and the system asks the user to sign in again

#### Scenario: No safe place for the login
- **WHEN** the computer cannot encrypt the login
- **THEN** the login is not stored, and the system says that the user must sign in again next time

#### Scenario: Sign out
- **WHEN** the user signs out
- **THEN** the login is removed from this computer and ended at GitLab
- **AND** the system says so when GitLab did not confirm this

#### Scenario: GitLab sends the request elsewhere
- **WHEN** GitLab answers a request with a redirect to an address outside its API
- **THEN** the system does not follow it, and the login goes nowhere else
- **AND** the system says that GitLab sent it to another address

#### Scenario: No command line tool
- **WHEN** the computer has no GitLab command line tool, or has one with a login
- **THEN** cairn works the same, and no message asks to install or sign in to a command line tool

### Requirement: Recently opened
The system SHALL list merge requests that were opened before, newest first, with the title, the number of viewed files and the last opened file.

#### Scenario: Continue
- **WHEN** the user picks a merge request from the list
- **THEN** the conversation opens and offers to continue at the place where the user stopped

#### Scenario: Reading progress
- **WHEN** the user viewed 1 of 8 files and goes back to the list
- **THEN** that merge request says "1 of 8 viewed", also after a restart

#### Scenario: Same number in different projects
- **WHEN** two links have the same merge request number but different project paths
- **THEN** each opens its own conversation and keeps its own reading progress
- **AND** the recent list shows enough of the host and project path to tell them apart

#### Scenario: First start
- **WHEN** no merge request was opened before
- **THEN** only the field for a link is shown, with one line that says merge requests will come back here

### Requirement: Write only when asked
The system SHALL change something in GitLab only after an action of the user that says so.

#### Scenario: Only reading
- **WHEN** the user opens a merge request, reads its files and marks them as viewed
- **THEN** every request to GitLab is a read request

#### Scenario: Login that can only read
- **WHEN** the account of the user is not allowed to write in this project
- **THEN** the user can still read, and the system says what is needed to comment
