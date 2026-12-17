# Spec Delta

## Purpose

Lets a reviewer get into a merge request quickly, and always know whether what they read is up to date.

## ADDED Requirements

### Requirement: Open by link
The system SHALL open a GitLab merge request when the user pastes its link on the start screen.

#### Scenario: Valid link
- **WHEN** the user pastes a link to a merge request they can access
- **THEN** the conversation of that merge request is shown

#### Scenario: Link to a part of a merge request
- **WHEN** the link points to a comment, a commit or the changes of a merge request
- **THEN** the conversation of that merge request is shown

#### Scenario: Not a merge request link
- **WHEN** the pasted text is not a link to a GitLab merge request
- **THEN** the system says so and keeps the pasted text in the field

#### Scenario: No access
- **WHEN** GitLab answers that the merge request does not exist or is not allowed
- **THEN** the system says that it does not exist or that the account has no access, and offers a way back

### Requirement: Recently opened
The system SHALL list merge requests that were opened before, newest first, with the title, the number of viewed files and the last opened file.

#### Scenario: Continue
- **WHEN** the user picks a merge request from the list
- **THEN** the conversation opens and offers to continue at the place where the user stopped

#### Scenario: Same number in different projects
- **WHEN** two links have the same merge request number but different hosts or project paths
- **THEN** each opens its own conversation and keeps its own reading progress
- **AND** the recent list shows enough of the host and project path to tell them apart

#### Scenario: First start
- **WHEN** no merge request was opened before
- **THEN** only the field for a link is shown, with one line that says merge requests will come back here

### Requirement: Sign in
The system SHALL have its own login on gitlab.com, which the user gives in the browser. For every other GitLab host, it SHALL use the login of `glab`. It SHALL NOT show a token, write it to a log, or store it as plain text.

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

#### Scenario: Self-hosted GitLab
- **WHEN** the link points to another host than gitlab.com and `glab` has a login for that host
- **THEN** the merge request opens in the same way

#### Scenario: Missing glab
- **WHEN** `glab` is needed but missing
- **THEN** the system offers installation instructions and a button to check again
- **AND** the pasted link stays in the field

#### Scenario: Not signed in with glab
- **WHEN** `glab` is needed and has no login for the host
- **THEN** the system shows the command that signs in to that host, and a button to check again

### Requirement: Refresh
The system SHALL fetch the merge request again when it is opened, when the window gets focus after at least one minute, and when the user asks for it.

#### Scenario: New commit while reading
- **WHEN** a refresh finds a new commit
- **THEN** the open file does not change by itself
- **AND** the system says that there is a newer version, with a button to show it

#### Scenario: New comment while reading
- **WHEN** a refresh finds a new comment
- **THEN** the comment is added and the text the user is reading does not move

### Requirement: Connection problems
The system SHALL keep the last fetched version readable when GitLab cannot be reached.

#### Scenario: GitLab does not answer
- **WHEN** a refresh fails
- **THEN** the system shows the time of the version on screen and a button to try again

#### Scenario: Offline at start
- **WHEN** the user is offline and picks a recently opened merge request
- **THEN** the parts that were fetched before are shown, with the time they were fetched
- **AND** a part that was never fetched says that it needs a connection

#### Scenario: Too many requests
- **WHEN** GitLab answers that there were too many requests
- **THEN** the system waits as long as GitLab asks and tries again

### Requirement: Read only
The system SHALL send only read requests to GitLab.

#### Scenario: Reading a merge request
- **WHEN** the user opens a merge request, reads its files and marks them as viewed
- **THEN** every request to the GitLab API is a GET request
