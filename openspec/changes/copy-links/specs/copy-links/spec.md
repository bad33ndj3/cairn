# Spec Delta

## Purpose

Lets a reviewer copy a link or a path with one action, to point someone else to the same place.

## ADDED Requirements

### Requirement: Copy the link of a merge request
The system SHALL offer a button in the header of an open review that copies the link of the merge request.

#### Scenario: Copy the link of a merge request
- **WHEN** the user presses "Copy link", with the mouse or the keyboard
- **THEN** the link of the merge request is on the clipboard

### Requirement: Copy the link of a comment
The system SHALL offer a button on every comment that is in GitLab, that copies the link to that one comment. The link SHALL come from the merge request and the number of the comment that cairn knows, never from the text of a comment.

#### Scenario: Copy the link of a comment
- **WHEN** a thread has a first comment and an answer, the text of the first has a link to somewhere else, and the user copies the link of each
- **THEN** each link is the link of this merge request with the number of that comment, such as `#note_345`

#### Scenario: Beside code and text
- **WHEN** the user reads a file with a thread
- **THEN** the comments there have the same button

#### Scenario: Pending comment
- **WHEN** a comment or an answer is pending
- **THEN** it has no such button, because it has no link yet
- **AND** once it is sent, it has the button

#### Scenario: Long conversation
- **WHEN** a merge request has more than 40 threads and the user goes to one far down
- **THEN** its comments have the button

### Requirement: Calm until needed
The button on a comment SHALL show when the user points at the comment or reaches the button with the keyboard. It SHALL NOT move anything when it shows.

#### Scenario: Point at a comment
- **WHEN** the user points at a comment
- **THEN** its button shows, and every comment stays where it was

#### Scenario: Keyboard
- **WHEN** the user goes to the button with Tab and presses Enter
- **THEN** the button shows, has the name "Copy link to this comment", and the link is on the clipboard

### Requirement: Copy the path of a file
The system SHALL offer a button in the bar above an open file that copies its full path in the repository, never a path on this computer.

#### Scenario: Copy the path of a file
- **WHEN** the user copies the path of a file
- **THEN** the full path in the repository is on the clipboard, also when the path is too long for one line
- **AND** for a renamed file it is the new path, and for a deleted file the path that it had

### Requirement: Say what is copied
The system SHALL confirm every copy with a check mark in the button and once with words for a screen reader, only when the text is on the clipboard. This SHALL be the same for every copy button, also for the source branch, a commit id and the skill. The button SHALL keep its size and place. Copying SHALL send no request to GitLab.

#### Scenario: Copied
- **WHEN** the user copies something
- **THEN** the copy icon turns into a check mark for a little more than a second, and cairn says once what is copied
- **AND** GitLab gets no request because of it

#### Scenario: Copying fails
- **WHEN** the clipboard does not take the text
- **THEN** cairn says that it could not copy it, and shows no check mark

#### Scenario: Second click
- **WHEN** the user presses the button again while it shows the check mark
- **THEN** cairn copies again, says it again, and the check mark stays for the full time from then

#### Scenario: Button that shows on hover
- **WHEN** the user copies the link of a comment and points somewhere else
- **THEN** the button stays until its check mark is gone

#### Scenario: Reduced motion
- **WHEN** the computer asks for less motion
- **THEN** the icon changes to the check mark and back without movement

#### Scenario: Narrow window
- **WHEN** the window is 640 pixels wide and the path of the file is long
- **THEN** all copy buttons are on the screen, in every theme

### Requirement: A copied link opens at that comment
The system SHALL open a pasted link to a comment with that comment on the screen.

#### Scenario: An answer far down
- **WHEN** the user pastes the copied link of answer 28 in a thread with 30 answers
- **THEN** cairn opens the thread with answer 28 on the screen, in the conversation or beside the code or text it belongs to

#### Scenario: Resolved thread
- **WHEN** that thread is resolved
- **THEN** the thread is open, with the comment on the screen
