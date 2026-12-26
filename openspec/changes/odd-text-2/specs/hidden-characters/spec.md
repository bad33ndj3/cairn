# Spec Delta

## ADDED Requirements

### Requirement: Hidden characters in a file
The system SHALL say above a changed file which changed lines have characters that show nothing or that change the order of the text on the screen. It SHALL say so too when the name of the file has them. It SHALL NOT say so about characters that belong in normal text, such as in an emoji or in Arabic.

#### Scenario: Hidden characters
- **WHEN** changed lines of a code file or a Markdown file have such characters
- **THEN** a card above the file names those lines
- **AND** a click on a line goes to it

#### Scenario: Characters that were there already
- **WHEN** only lines that did not change have such characters
- **THEN** there is no card
