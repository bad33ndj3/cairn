# Spec Delta

## Purpose

Every screen of cairn sits in the same frame: a band on top and a status bar at the bottom. The band names the app and holds the way back and the search field. The bar says how the connection with GitLab is and what waits for the user.

## ADDED Requirements

### Requirement: Same frame on every screen
The system SHALL show the same band of 44 px on top and the same status bar of 32 px at the bottom of every screen. The band SHALL use `bg-brand` with `on-brand` text.

#### Scenario: Start screen
- **WHEN** the user is on the start screen
- **THEN** the band shows the stones mark, the wordmark "cairn" and a search field "Search, or paste a GitLab link"
- **AND** the bar shows "gitlab.com · you", the time of the last check of the list, and Refresh

#### Scenario: In a merge request
- **WHEN** the user opens a merge request
- **THEN** the band also shows "Merge requests", which goes back to the start screen, the project and number of the merge request, and Open in GitLab
- **AND** the search field says "Search files and words"
- **AND** the bar shows the time of the last check of the merge request, and Refresh

#### Scenario: Pending comments
- **WHEN** the user has pending comments in the open merge request
- **THEN** the bar says how many, such as "1 pending comment, kept on this computer"
- **AND** after going back to the start screen the bar no longer says it

#### Scenario: Failed pipeline
- **WHEN** the latest pipeline of the version on the screen failed
- **THEN** the bar shows "Pipeline failed", which opens the pipelines in GitLab

### Requirement: Connection in the status bar
The system SHALL say in the status bar when the last check of the screen did not reach GitLab, and SHALL keep the last data on the screen with its time. It SHALL say a problem of a check in the background out loud once, and never the time of a check.

#### Scenario: Network off
- **WHEN** GitLab cannot be reached while a merge request is open
- **THEN** after the next check the bar says "GitLab does not answer. cairn keeps trying."
- **AND** the time of the last check stays the time of the data on the screen, and no banner appears
- **AND** after the next check that reaches GitLab, the bar says "gitlab.com · you" again

#### Scenario: Offline computer
- **WHEN** the computer has no network at all
- **THEN** the bar says "You are offline. You can read on.", also before a check fails

#### Scenario: Too many requests
- **WHEN** GitLab answers a check with "too many requests"
- **THEN** the bar says "GitLab asks cairn to wait."

#### Scenario: Not signed in
- **WHEN** there is no login, or GitLab ended it
- **THEN** the bar says "gitlab.com · not signed in", without saying it out loud

### Requirement: Search from the band
The system SHALL open Search anything from the search field in the band. There SHALL be no second search.

#### Scenario: Typing in the field
- **WHEN** the user clicks the field, or types or pastes in it
- **THEN** Search anything opens with what the user typed or pasted
- **AND** the field in the band stays empty

#### Scenario: Focus on the band
- **WHEN** the field or a button in the band has the keyboard focus
- **THEN** the focus ring has the colour `on-brand`

### Requirement: Calm contour lines
The system SHALL show a strip of a hiking map in the band, in its own zone between the title and the search field, fading out at both ends. The map SHALL slide sideways with CSS only, by moving one picture, and SHALL be hidden from screen readers.

#### Scenario: A strip of a hiking map
- **WHEN** the window is 1100 px wide or wider
- **THEN** the band shows height lines that never cross, with every fifth line drawn stronger
- **AND** a dashed trail with cairns on it, and the height of a top in metres
- **AND** the map slides to the left at about 5.8 px per second, one round of 1040 px in 180 seconds, and the end of a round joins its start

#### Scenario: Reduced motion
- **WHEN** the system asks for reduced motion
- **THEN** the map stands still, as a picture

#### Scenario: Hidden window
- **WHEN** the window is hidden
- **THEN** the map stands still, and moves again when the window comes back

#### Scenario: Narrow window
- **WHEN** the window is narrower than 1100 px
- **THEN** the map is gone, and the mark and the search field stay
