# Spec Delta

## Purpose

Says where cairn shows a failure of GitLab or of the connection, and what keeps working while it lasts.

## ADDED Requirements

### Requirement: No access takes the full screen
The system SHALL show a merge request that GitLab does not give (it does not exist, or the account has no access) as one card that covers the screen between the band and the status bar. The card SHALL name the merge request, say "It does not exist, or your account has no access.", and offer Back. Back SHALL return to the screen the user came from, as it was.

#### Scenario: Merge request that GitLab does not give
- **WHEN** the user opens a link to a merge request that GitLab answers with "not found", from the start screen or from Search anything
- **THEN** the card "You cannot open !77 in parcels/api" covers the screen, with Back in focus
- **AND** the screen behind it cannot be reached with the keyboard or the mouse
- **AND** Back shows the start screen with the typed link, or the merge request that was open

#### Scenario: No access blocks shortcuts

- **WHEN** the user presses v while Back has focus
- **THEN** the hidden file stays unviewed and Back returns to that file

### Requirement: Offline shows in the status bar
The system SHALL say "You are offline. You can read on." in the status bar while the computer has no connection. Files that were read before SHALL stay readable, and marks and new comments SHALL stay on this computer, without a banner or a pop-up.

#### Scenario: Offline
- **WHEN** the computer goes offline while a merge request is open
- **THEN** the status bar says "You are offline. You can read on."
- **AND** files that were read before still show, and "Viewed, next" still marks a file
- **AND** a file that was never fetched says that it needs a connection
- **AND** a new comment shows as pending, the bar counts it as kept on this computer, and nothing is sent to GitLab

### Requirement: Too many requests shows in the status bar and above the list
The system SHALL keep the last list when GitLab says "too many requests", say it in the status bar and in the line above the list with the age of the list, and SHALL NOT ask again before the wait that GitLab gave in `Retry-After`.

#### Scenario: Too many requests
- **WHEN** GitLab answers the list with HTTP 429 and `Retry-After: 120`
- **THEN** the list stays, the line above it says "GitLab asks cairn to wait. The list is from … ago. cairn tries again by itself." with the age of the list, and the status bar says "GitLab asks cairn to wait."
- **AND** there is no banner or pop-up
- **AND** cairn does not ask again within 110 seconds, asks again by itself after 120 seconds, and then the line and the words in the bar go away
