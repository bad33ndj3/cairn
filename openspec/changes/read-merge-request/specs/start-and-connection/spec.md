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

#### Scenario: Reading progress
- **WHEN** the user viewed 1 of 8 files and goes back to the list
- **THEN** that merge request says "1 of 8 viewed", also after a restart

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
The system SHALL keep an open merge request up to date by itself. It SHALL look for news about every 30 seconds while the window can be seen, and at once when the window comes back or the connection returns. It SHALL fetch the whole merge request only when something is new, when the merge request is opened, and when the user asks for it. What the system does by itself SHALL be only reading.

#### Scenario: Something new
- **WHEN** somebody writes or changes a comment, answers, resolves a thread or approves, or when the pipeline gets another state
- **THEN** it is on the screen after the next look, without an action of the user
- **AND** a thread that was open stays open, also when somebody else resolved it

#### Scenario: Nothing new
- **WHEN** a look finds nothing new
- **THEN** the time of the last check in the status bar, in the tooltip of Refresh, is the time of that look
- **AND** nothing is announced, and the Refresh button does not change

#### Scenario: Hidden window
- **WHEN** the window is hidden or minimized
- **THEN** the system does not look
- **AND** it looks at once when the window comes back

#### Scenario: New comment while typing
- **WHEN** a look finds a new comment while the user types
- **THEN** the typed text, the caret and the focus stay, and the field stays at the same height on the screen
- **AND** every dotted line still goes from its card to its block

#### Scenario: New comment while reading
- **WHEN** a look finds a new comment above the text the user is reading
- **THEN** the comment is added and the text the user is reading does not move
- **AND** chosen text stays chosen

#### Scenario: New commit while reading
- **WHEN** a look or a refresh finds a new commit
- **THEN** the open file does not change by itself
- **AND** the system says once that there is a newer version, with a button to show it
- **AND** after an earlier review, that button shows what is new since that review

#### Scenario: News while sending
- **WHEN** it is time to look while a comment is being sent
- **THEN** the comment is in the merge request once, and no text is lost

#### Scenario: A comment that only this computer has
- **WHEN** a look finds news while a pending comment is not in GitLab yet
- **THEN** the system does not send that comment
- **AND** it goes to GitLab when the user clicks Refresh or writes another comment

### Requirement: Connection problems
The system SHALL keep the last fetched version readable when GitLab cannot be reached.

#### Scenario: GitLab does not answer
- **WHEN** a refresh that the user asked for fails
- **THEN** the system shows the time of the version on screen and a button to try again

#### Scenario: No answer in the background
- **WHEN** the system looks for news and GitLab does not answer
- **THEN** it says so once, in a few words, and the page stays as it is
- **AND** it waits longer after each failure, at most five minutes, and goes on by itself

#### Scenario: Login expired in the background
- **WHEN** the system looks for news and GitLab no longer accepts the login
- **THEN** it asks once to sign in, and goes on by itself after that

#### Scenario: Offline at start
- **WHEN** the user is offline and picks a recently opened merge request
- **THEN** the parts that were fetched before are shown, with the time they were fetched
- **AND** a part that was never fetched says that it needs a connection

#### Scenario: Too many requests
- **WHEN** GitLab answers that there were too many requests
- **THEN** the system waits as long as GitLab asks and tries again, also when the window comes back earlier
- **AND** when GitLab asks for more than an hour, the system tries again after an hour

### Requirement: Read only
The system SHALL send only read requests to GitLab.

#### Scenario: Reading a merge request
- **WHEN** the user opens a merge request, reads its files and marks them as viewed
- **THEN** every request to the GitLab API is a GET request
