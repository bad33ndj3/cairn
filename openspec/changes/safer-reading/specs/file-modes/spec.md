# Spec Delta

## ADDED Requirements

### Requirement: Mode of a file
The system SHALL say above a file, in words, that it is a new link to another place, that it is a new program, or that its mode changed. It SHALL say so for code and for Markdown, also when the file has changed lines.

#### Scenario: New link
- **WHEN** a merge request adds a file that is a link to another place
- **THEN** a label above the file says so

#### Scenario: New program
- **WHEN** a merge request adds a file that the computer can run as a program
- **THEN** a label above the file says so

#### Scenario: Changed mode
- **WHEN** the lines and the mode of a file changed
- **THEN** a label above the changed lines says what the file is now, with the old and the new mode

#### Scenario: New link or program
- **WHEN** a new link or a new program has the same lines as normal new files
- **THEN** it is not in one group with them, and the page of that group says why

#### Scenario: Viewed files of an older cairn
- **WHEN** the user viewed files with a cairn that did not know the mode of new files
- **THEN** those files stay viewed after the update, and the labels show

#### Scenario: Program after viewing
- **WHEN** the user viewed a new file, and it becomes a program with the same lines
- **THEN** it counts as changed since the user viewed it
