# Spec Delta

## ADDED Requirements

### Requirement: Read on with the keyboard
The system SHALL let the keys that scroll work in a file as soon as it is open, without a click, when nothing else has the focus.

#### Scenario: Read on in a file that just opened
- **WHEN** a file opens after "Start with", "Viewed, next" or `v`, and the user presses Space
- **THEN** the text scrolls one screen, in a document and in code

#### Scenario: Read on from the place of last time
- **WHEN** a file opens at the place where the user stopped
- **THEN** it stays at that place, and Space reads on from there

#### Scenario: The focus is somewhere else
- **WHEN** a file comes in while a row of the file list, a field, the search or a panel has the focus
- **THEN** the focus stays there
