# Spec Delta

## Purpose

Lets a reviewer write down a thought at the exact place it is about, without losing their place or their text.

## ADDED Requirements

### Requirement: Comment on a line
The system SHALL let the user start a thread on any line that is shown in a diff.

#### Scenario: Start a thread
- **WHEN** the user clicks a line number, or presses `c` on a line
- **THEN** a text field opens below that line, with the choices "Add to review" and "Send now"

#### Scenario: Removed line
- **WHEN** the user comments on a removed line
- **THEN** the thread belongs to that line in the old version

#### Scenario: Empty text
- **WHEN** the text field is empty or has only spaces
- **THEN** nothing can be added or sent

### Requirement: Comment on several lines
The system SHALL let the user start one thread on several lines that follow each other.

#### Scenario: Drag
- **WHEN** the user drags over the line numbers 36 to 44
- **THEN** those line numbers are marked and the text field says "New thread on lines 36 to 44"

#### Scenario: Extend with Shift
- **WHEN** a new thread is open on line 36 and the user holds Shift and clicks line 44
- **THEN** the thread covers lines 36 to 44, and the text that was already typed stays

#### Scenario: Keyboard
- **WHEN** the user presses Shift with the up or down arrow, and then `c`
- **THEN** the thread covers all selected lines

#### Scenario: Side by side
- **WHEN** the user selects lines in the side-by-side layout
- **THEN** the selection stays on the side where it started, and only that side is marked

### Requirement: More than one thread in one place
The system SHALL let the user start another thread on a line, lines or a block that already has a thread.

#### Scenario: New thread beside an old one
- **WHEN** a line has a thread and the user chooses "New thread"
- **THEN** a new text field opens below the existing threads of that line

#### Scenario: Click on a line with a thread
- **WHEN** the user clicks the number of a line that already has a thread
- **THEN** a new thread starts, and the existing thread stays as it was

#### Scenario: Resolve one of two
- **WHEN** a line has two threads and the user resolves one
- **THEN** the other thread stays open

### Requirement: Comment on a rendered page
The system SHALL let the user comment on a block, on several blocks or on selected text of a rendered Markdown page, without showing a button in the page itself. The thread is placed on the lines of the Markdown file that belong to it.

#### Scenario: Selected text
- **WHEN** the user selects a sentence and starts a thread
- **THEN** the comment starts with that sentence as a quote

#### Scenario: Several blocks
- **WHEN** the user holds Shift and clicks a second block, or selects text over several blocks
- **THEN** one thread covers all blocks between them

#### Scenario: Part of a diagram
- **WHEN** the user clicks a part of a Mermaid diagram
- **THEN** the comment starts with the name of that part as a quote, and belongs to the lines of the diagram

#### Scenario: Read it in GitLab
- **WHEN** someone opens the comment in GitLab
- **THEN** it stands at the same lines of the Markdown file, with the quote in the text

### Requirement: Place that GitLab does not accept
The system SHALL keep a comment when GitLab does not accept its lines, and SHALL offer to put it on the whole file. The text then names the file and the lines. Only an action of the user moves it there.

#### Scenario: Send now on a refused line
- **WHEN** GitLab refuses a comment on its lines, such as a line that is not part of the changes
- **THEN** the system says so, sends nothing and keeps the text
- **AND** it offers to send the comment on the whole file, with the file and the lines at the start of the text

#### Scenario: Pending comment on a refused line
- **WHEN** GitLab cannot place a comment that the user added to the review
- **THEN** the comment stays pending with the reason
- **AND** a button puts it on the whole file, with the file and the lines at the start of the text

### Requirement: Pending or sent
The system SHALL show for every comment of the user whether it is pending or sent. A pending comment is visible only to the user.

#### Scenario: Add to review
- **WHEN** the user chooses "Add to review"
- **THEN** the comment is shown at its place with the label "Pending"
- **AND** nobody else can see it

#### Scenario: Send now
- **WHEN** the user chooses "Send now"
- **THEN** only that comment is sent, and the other pending comments stay pending

#### Scenario: Change or delete a pending comment
- **WHEN** the user changes or deletes a pending comment
- **THEN** it changes or disappears, and nobody gets a message about it

### Requirement: Answer and resolve
The system SHALL let the user answer, resolve and reopen a thread, both in the file and in the conversation.

#### Scenario: Same thread in two places
- **WHEN** the user answers or resolves a thread in the conversation
- **THEN** the same answer and state are shown at the line in the file

#### Scenario: Pending answer
- **WHEN** the user adds an answer to the review
- **THEN** the answer stays pending until the review is sent

#### Scenario: Not allowed
- **WHEN** GitLab does not let the user resolve a thread
- **THEN** the thread stays open and the system says why

#### Scenario: Sending fails
- **WHEN** GitLab does not accept an answer or a new state
- **THEN** the old state is shown again, and the text of the answer is kept

### Requirement: General comment
The system SHALL let the user write a comment on the whole merge request from the conversation.

#### Scenario: Place a general comment
- **WHEN** the user sends a general comment
- **THEN** it is shown in the conversation without a file or line

### Requirement: Text is never lost
The system SHALL keep text that is not sent yet on the user's own computer until the user sends or deletes it.

#### Scenario: Click somewhere else
- **WHEN** a text field contains text and the user clicks another line or opens another file
- **THEN** the text is still there when the user comes back

#### Scenario: The list says "Not sent"
- **WHEN** the user types the first word of a text at a file, or takes the last word away
- **THEN** "Not sent" comes beside that file in the list, or goes, without waiting for anything else

#### Scenario: Restart
- **WHEN** cairn closes while a text field contains text or a comment is pending
- **THEN** both are still there after the restart, at the same place

#### Scenario: Offline
- **WHEN** there is no internet
- **THEN** the user can still write pending comments
- **AND** the system says that they are kept on this computer

#### Scenario: Login expired
- **WHEN** the login expires while the user is writing
- **THEN** the text stays, and it can be sent after signing in again

#### Scenario: New commit while writing
- **WHEN** a new commit changes or removes the lines of a pending comment
- **THEN** the comment stays pending with the old lines, and the system says that the lines changed
