# Spec Delta

## ADDED Requirements

### Requirement: Stored file that does not open
When cairn cannot open what it stored, the system SHALL say so in a dialog, with the place of the file, before there is a window. It SHALL offer to quit and to show the file. It SHALL never remove that file, or the file beside it with the last changes, or write over what is in them.

#### Scenario: Damaged database
- **WHEN** cairn starts and the stored file is damaged
- **THEN** a dialog says that cairn cannot read it, that it is damaged or made by a newer cairn, that texts that are not sent can still be in it, and where it is
- **AND** the user can quit, see the file, or start with a new one

#### Scenario: Only the last changes are left
- **WHEN** cairn starts and the stored file is missing or empty, but the file beside it with the last changes is there
- **THEN** the same dialog shows, and it names a file that is there
- **AND** cairn does not make a new file until the user chooses that

#### Scenario: Start with a new file
- **WHEN** the user chooses to start with a new file
- **THEN** the damaged one is in a folder of its own beside the new one, with all that was in it
- **AND** the start screen opens

#### Scenario: File in use
- **WHEN** the stored file is not damaged, but does not open now
- **THEN** the dialog offers to try again, and does not offer a new file
