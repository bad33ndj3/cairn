# Spec Delta

## Purpose

Lets a reviewer look at their own comments calmly, make a decision, and send it all in one go.

## ADDED Requirements

### Requirement: List of pending comments
The system SHALL show all pending comments in one list before the review is sent.

#### Scenario: Go through the list
- **WHEN** the user opens "Finish review" with three pending comments
- **THEN** all three are shown with their text, file and lines, such as `worker.go:36-44`
- **AND** each can be changed or deleted there

#### Scenario: Look at the place again
- **WHEN** the user follows a comment in the list to its place, and comes back
- **THEN** the list and the typed summary are still the same

#### Scenario: Where the review stands
- **WHEN** the list is open
- **THEN** the number of viewed files, the number of open threads and the state of the pipeline are shown

### Requirement: Reading comes first
The system SHALL show "Finish review" as a button with a border, so the next reading step is the only blue button.

#### Scenario: Reading comes first
- **WHEN** the conversation offers the next file to read
- **THEN** that is the only blue button, and "Finish review" has a border

### Requirement: Decision
The system SHALL let the user finish a review with Comment, Approve or Request changes, and an optional summary.

#### Scenario: Nothing to send
- **WHEN** there is no pending comment and no summary
- **THEN** Comment cannot be chosen, and Approve can

#### Scenario: Approve with unread files
- **WHEN** the user approves and not all files are viewed
- **THEN** the number of files that are not viewed is shown, and the user can still approve

#### Scenario: Request changes is only a comment
- **WHEN** the user is not allowed to request changes in this project
- **THEN** that choice is not available and the system says why

#### Scenario: Request changes does not block
- **WHEN** GitLab does not block merging after Request changes
- **THEN** the system says so before the user sends the review

#### Scenario: Own merge request
- **WHEN** the project does not let the author approve
- **THEN** the author can only choose Comment

#### Scenario: Take back an approval
- **WHEN** the user approved before
- **THEN** the user can take the approval back

### Requirement: Approve what you have read
The system SHALL approve only the commit that is on the screen.

#### Scenario: New commit just before approving
- **WHEN** the author pushed a commit that the user has not seen yet
- **THEN** the approval is not sent
- **AND** the system says that there is a newer version and offers to show it

#### Scenario: Comments with an old version
- **WHEN** the approval is stopped because of a newer version
- **THEN** all pending comments and the summary are kept

### Requirement: Send the review
The system SHALL send all pending comments, the summary and the decision together, and SHALL say what was sent and what was not.

#### Scenario: Everything is sent
- **WHEN** GitLab accepts everything
- **THEN** no comment is pending anymore, and the decision is shown at the name of the user

#### Scenario: Pending comment that changed in GitLab
- **WHEN** a pending comment changes in GitLab while cairn reads the merge request again, before sending
- **THEN** nothing is sent, and the system shows the list as it is now

#### Scenario: One comment is refused
- **WHEN** GitLab accepts one of two comments
- **THEN** the system says "1 of 2 comments was not sent" with the reason
- **AND** the refused comment stays pending, with the choices "Try again" and "Copy text"

#### Scenario: Comments fail and the decision is Approve
- **WHEN** a comment is refused and the user chose Approve
- **THEN** the approval is not sent until the user has handled that comment or chooses to approve anyway

#### Scenario: Answer from GitLab is missing
- **WHEN** the connection stops while sending
- **THEN** the system first checks what GitLab received, and sends no comment twice
