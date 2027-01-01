# Spec Delta

## ADDED Requirements

### Requirement: Only what arrived is done
The system SHALL remove a text from the user's own computer only when that same text arrived at the place it was sent to.

#### Scenario: The same words in two threads
- **WHEN** GitLab did not answer when the user sent an answer, and the user then sends the same words in another thread
- **THEN** the first answer is still there, and can be sent again

#### Scenario: The same words on two lines
- **WHEN** GitLab did not answer when the user sent a comment on a line, and the user then sends the same words on another line
- **THEN** the first comment is still there, and can be sent again

#### Scenario: More lines after a lost answer
- **WHEN** a comment arrived but the answer of GitLab got lost, and the user gives the same words more lines and sends again
- **THEN** cairn finds the comment at the place where it was sent, and does not send it again

#### Scenario: More lines while a comment goes to the review
- **WHEN** the user adds a comment to the review, and gives it more lines before GitLab answers
- **THEN** there is one pending comment, at the lines where it went, with all the words of the user

#### Scenario: Typing while a comment is on its way
- **WHEN** the user types on in the field while GitLab did not answer yet, such as after reading another page
- **THEN** the words that were sent arrive once
- **AND** the field keeps all its words as a text that is not sent

### Requirement: Text on the version that was read
The system SHALL keep a text with the version that was on the screen, also when the merge request goes to another target branch and the head commit stays the same.

#### Scenario: Comment after another target branch
- **WHEN** the target branch changed in the background, and the user comments on a line of the version that is still on the screen
- **THEN** the comment goes to the line that the user read, in that version

#### Scenario: Comment on a file that left the merge request
- **WHEN** the target branch changed, and the user writes on a file that is not in the newer version
- **THEN** the words are stored, also after a restart

#### Scenario: Text from an older cairn
- **WHEN** an older cairn stored a text without the version of the target branch, and the user updates cairn
- **THEN** the text is still there, at the lines where it was written

### Requirement: Removed lines after another target branch
The system SHALL show a comment or a text on a removed line only at that same line, also when the merge request goes to another target branch and the head commit stays the same. It SHALL NOT show or send the words of another line with it.

#### Scenario: Comment on a removed line after another target branch
- **WHEN** the old text of the new target branch still has the removed line, at another number
- **THEN** the comment and the unsent text stand at that line in the file, with the number it has now
- **AND** the conversation shows that line with the comment

#### Scenario: Removed line that the new target branch does not have
- **WHEN** the old text of the new target branch does not have the removed line, or the system cannot read the old text
- **THEN** the comment stands above the diff with the text "Outdated thread" and the line of the version it was written on
- **AND** in Markdown it stands above the text with "Written on another version. The text at these lines is different now" and that line
- **AND** the conversation says "Outdated thread" too, and shows the words of the old line when the system can read them

#### Scenario: Number of a removed line without its texts
- **WHEN** the target branch changes, and the system names a removed line where it does not show the lines, such as a collapsed file, the list of pending comments or a file that is gone
- **THEN** the number has the words "of the version it was written on"
- **AND** the system does not ask for the texts only to name the line

#### Scenario: Quote after another target branch
- **WHEN** the user wrote on a removed line of a file without a diff, the target branch changes, and the user sends the text
- **THEN** the comment names the line and the words of the version that the user read
- **AND** the same goes for a new line that a push moved
- **AND** when the system cannot read those words, or the lines of the text change while it reads them, it sends nothing and keeps the text
