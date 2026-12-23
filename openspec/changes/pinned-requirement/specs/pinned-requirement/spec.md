# Spec Delta

## Purpose

Keeps one text of the spec above the code while the reviewer checks if the code does it.

## ADDED Requirements

### Requirement: Pin a text
The system SHALL let the user pin one text of a page of text, with the mouse and with the keyboard. A new pinned text replaces the one before.

#### Scenario: Pin a scenario
- **WHEN** the user presses `p` on a line of a scenario
- **THEN** the whole scenario is pinned, with its name and all its WHEN and THEN lines

#### Scenario: Pin a sentence
- **WHEN** the user selects words and chooses the pin button
- **THEN** the whole sentence with those words is pinned

#### Scenario: Pin a requirement
- **WHEN** the user presses `p` on the heading of a requirement
- **THEN** the heading and its text are pinned, without its scenarios

#### Scenario: Unpin with the same key
- **WHEN** the user presses `p` on the text that is pinned
- **THEN** it is not pinned anymore

#### Scenario: Old text
- **WHEN** the user tries to pin removed text
- **THEN** nothing is pinned and the system says why

### Requirement: The pinned text above the code
The system SHALL show the pinned text above every file of code, with its file and version, and SHALL NOT cover a line of code with it.

#### Scenario: Nothing pinned
- **WHEN** nothing is pinned
- **THEN** a page of code shows nothing about pinning

#### Scenario: Read it above two files
- **WHEN** the user pins a text and opens one file of code after another
- **THEN** the text stands above both, in at most 4 lines and with a way to scroll to the rest

#### Scenario: Fold
- **WHEN** the user folds the pinned text in the middle of a file
- **THEN** it takes one line, and the lines of code stay at the same height

#### Scenario: Go to its place and back
- **WHEN** the user presses `p` in a file of code, and then `b`
- **THEN** the page of text opens at the pinned text, and then the code opens at the same line

#### Scenario: Unpin
- **WHEN** the user chooses "Unpin"
- **THEN** the strip goes away

#### Scenario: Hostile text
- **WHEN** the pinned text holds HTML, a link or a very long word
- **THEN** it is shown as plain text and the page does not become wider

### Requirement: The pinned text after a push
The system SHALL compare the pinned text with the version on the screen, and SHALL NOT show old words as the words of that version.

#### Scenario: The text did not change
- **WHEN** the newer version has the same text, also on other lines
- **THEN** the strip shows it with the newer version

#### Scenario: Another commit changes the text
- **WHEN** the newer version has other words, or one more line in the pinned scenario
- **THEN** the strip says that it changed, and shows the old words only when the user asks, with their version

#### Scenario: Another commit removes the file
- **WHEN** the file of the pinned text is not in the newer version
- **THEN** the strip says so and offers no place to go to

#### Scenario: This computer cannot tell
- **WHEN** this computer does not have what it needs to compare
- **THEN** the strip says that it does not know, and opening the file answers it

### Requirement: Only on this computer
The system SHALL keep the pinned text with this merge request on this computer, and SHALL NOT send it to GitLab or ask GitLab for it.

#### Scenario: Restart
- **WHEN** the user closes and opens cairn
- **THEN** the same text is pinned, folded or not as before
