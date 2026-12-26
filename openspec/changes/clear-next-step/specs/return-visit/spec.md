# Spec Delta

## ADDED Requirements

### Requirement: Only what was on the screen counts as viewed
The system SHALL NOT mark a file as viewed from the page that says that nothing changed in it since the review.

#### Scenario: Viewed on a page without news
- **WHEN** the page says that nothing changed in this file since the review, and the user presses the key for viewed
- **THEN** the next changed file opens, and no file is marked as viewed
- **AND** "Next changed file" is the only filled button of the page

### Requirement: From the file of last time to what is new
The system SHALL show the newest version by itself when the file that opens looks the same in it and the user did nothing yet, and SHALL offer the next changed file that is not viewed. In every other case the version SHALL stay until the user asks for the newer one.

#### Scenario: Push in another file
- **WHEN** the user stopped in a file, the author pushed a change in another file, and the user opens the merge request again
- **THEN** the same file opens at the same place, in the newest version, and the text does not move
- **AND** the bar above it has "Next changed file: worker.ts", which opens that file with only the new changes

#### Scenario: Push that touches what the user reads
- **WHEN** the open file has other text or another comment in the newest version, or the user scrolled, clicked or typed since it opened, or has text that is not sent, or GitLab is slow with the text
- **THEN** the version on the screen stays, and cairn offers the newer version

#### Scenario: Push while the open file has a picture
- **WHEN** the open file is a picture, Markdown with a picture, or a file that is too large for a diff, and the author pushed
- **THEN** the version on the screen stays, and cairn offers the newer version

#### Scenario: The user acts while cairn compares the versions
- **WHEN** the user resolves a thread or adds a comment before cairn knows whether the open file looks the same
- **THEN** the thread stays resolved and the comment stays on the screen
- **AND** the version on the screen stays, and cairn offers the newer version

#### Scenario: What is new, from a file without news
- **WHEN** the user chooses "Show what is new since your review" while the open file has no news
- **THEN** the next changed file opens with only the new changes
- **AND** the switch "Since your review" still keeps the open file
- **AND** when the user scrolls, clicks or types before cairn knows what is new, the open file stays, and the bar has "Next changed file"
