# Spec Delta

## Purpose

What the finished overhaul guarantees about how the screens match the build design.

## ADDED Requirements

### Requirement: Screens match the build design
The system SHALL show every screen of the build design (`lean="1"`) as drawn, in each of the three themes, apart from differences that the owner decided or that OVERNIGHT.md logs as deliberate.

#### Scenario: Review in three themes
- **WHEN** each changed screen is captured at 1440 px in Black, Light and Lavender and put next to the rendered design
- **THEN** the review finds no difference marked must-fix

#### Scenario: Diff and diagrams follow the theme
- **WHEN** the user picks Light
- **THEN** the code diff and diagrams use light colours, not dark ones

### Requirement: The list shows progress and risk
The system SHALL fill the Viewed and Risk columns of the merge request list from the stored reading progress and the reading order.

#### Scenario: Progress after reading
- **WHEN** the user has viewed 3 of 9 files of a merge request and comes back to the list
- **THEN** its row shows 3 of 9 as viewed

#### Scenario: No reading order
- **WHEN** a merge request has no reading order
- **THEN** its Risk cell is empty, not zero

### Requirement: Conversation beside the reading order
The conversation SHALL centre the discussion beside the reading order card and the Checks card. The list of files belongs only on Files.

#### Scenario: Thread with a diff
- **WHEN** a file thread refers to lines in the current patch
- **THEN** the thread shows their text and an inline reply field
- **AND** an older or unavailable patch never substitutes unrelated lines

### Requirement: Recovery in place
A rate limit SHALL keep the dated list under a card with Retry. Offline status SHALL explain where pending comments stay.

#### Scenario: Keep reading
- **WHEN** GitLab asks cairn to wait or the computer goes offline
- **THEN** the last data stays visible with the retry or local storage message

### Requirement: Search in the band
Home SHALL use one search field for links and list filtering. Sign out SHALL be in Settings, with words (see `multiple-accounts`).

#### Scenario: Keyboard from the band
- **WHEN** a signed-in user filters the list in the band and presses Down
- **THEN** the first matching row receives focus and Enter opens it
