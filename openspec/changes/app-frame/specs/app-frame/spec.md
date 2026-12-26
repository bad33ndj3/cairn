# Spec Delta

## Purpose

Every screen of cairn sits in the same frame: a band on top and a status bar at the bottom. The band names the app and holds the way back and the search field. The bar says how the connection with GitLab is and what waits for the user.

## ADDED Requirements

### Requirement: Same frame on every screen
The system SHALL show the same band of 44 px on top and the same status bar of 32 px at the bottom of every screen. The band SHALL use `bg-brand` with `on-brand` text.

#### Scenario: Start screen
- **WHEN** the user is on the start screen
- **THEN** the band shows the stones mark, the wordmark "cairn" and a search field "Search, or paste a GitLab link"
- **AND** the bar shows Refresh and "gitlab.com · @robin", and no word about the check

#### Scenario: In a merge request
- **WHEN** the user opens a merge request
- **THEN** the band also shows "Merge requests", which goes back to the start screen, the project and number of the merge request, and Open in GitLab
- **AND** the search field says "Search files and words"
- **AND** the bar shows Refresh and "gitlab.com · @robin", and no word about the check

#### Scenario: Pending comments
- **WHEN** the user has pending comments in the open merge request
- **THEN** the bar says how many at its right end, such as "1 pending comment", and its tooltip says "1 pending comment, kept on this computer"
- **AND** after going back to the start screen the bar no longer says it

#### Scenario: Places and tabs keep their place
- **WHEN** the user goes from "Merge requests" to "Settings", or from one tab of a merge request to another
- **THEN** the current place is bold, and no place or tab moves or changes its width
- **AND** every place and tab keeps its name for a screen reader

#### Scenario: Lines on whole pixels
- **WHEN** the user opens any screen
- **THEN** the hairline of the band and of the bar is drawn inside them, so what stands in them starts on a whole pixel
- **AND** the band is still 44 px and the bar 32 px

#### Scenario: Failed pipeline
- **WHEN** the latest pipeline of the version on the screen failed
- **THEN** the bar shows "Pipeline failed", which opens the pipelines in GitLab

#### Scenario: Window gets another size
- **WHEN** the user makes the window lower, higher, narrower or wider, on any screen of the computer
- **THEN** the band stays at the top edge and the status bar at the bottom edge
- **AND** the color behind the page is the background of the theme, so nothing flashes

### Requirement: Connection in the status bar
The system SHALL say in the status bar when the last check of the screen did not reach GitLab, and SHALL keep the last data on the screen with its time. It SHALL say a problem of a check in the background out loud once, and never the time of a check.

#### Scenario: Network off
- **WHEN** GitLab cannot be reached while a merge request is open
- **THEN** after the next check the bar says "GitLab does not answer. cairn keeps trying."
- **AND** the time of the last check stays the time of the data on the screen, and no banner appears
- **AND** after the next check that reaches GitLab, the bar says "gitlab.com · @robin" again

#### Scenario: Offline computer
- **WHEN** the computer has no network at all
- **THEN** the bar says "You are offline. You can read on.", also before a check fails

#### Scenario: Too many requests
- **WHEN** GitLab answers a check with "too many requests"
- **THEN** the bar says "GitLab asks cairn to wait."

#### Scenario: Not signed in
- **WHEN** there is no login, or GitLab ended it
- **THEN** the bar says "gitlab.com · not signed in", without saying it out loud

### Requirement: Quiet until behind
The system SHALL say nothing about the check in the status bar while the screen is up to date, and SHALL keep the time of the last check in the tooltip of Refresh. It SHALL say how far the screen is behind, in whole minutes, hours or days, when the last check that GitLab answered is older than 2 minutes in a merge request or 10 minutes in the list. Refresh SHALL keep its name, its place and its width, and SHALL stay usable during a check that cairn started by itself.

#### Scenario: Behind in a review
- **WHEN** GitLab misses one check of an open merge request
- **THEN** the bar says "GitLab does not answer. cairn keeps trying." at once, and nothing about the age
- **WHEN** GitLab misses the next check too, and the last answer is 2 minutes old
- **THEN** the bar also says "2 min behind", and Refresh and "Pipeline failed" have not moved
- **AND** after the next check that reaches GitLab the words are gone

#### Scenario: Back after a hidden window
- **WHEN** the window was hidden for hours and comes back
- **THEN** cairn checks first, and the bar says nothing while that check takes less than 10 seconds
- **AND** when the check takes longer, the bar says how far behind the screen is, such as "3 h behind", until GitLab answers

#### Scenario: The list
- **WHEN** the list waits 5 minutes for its next check
- **THEN** the bar says nothing about the check
- **WHEN** cairn checks the list by itself
- **THEN** the icon of Refresh turns, Refresh keeps its place and width, and a press on it shows "Checking GitLab…"
- **WHEN** GitLab has not answered the list for 10 minutes
- **THEN** the bar says "10 min behind"

#### Scenario: Reduced motion in the bar
- **WHEN** the system asks for reduced motion
- **THEN** the icon of Refresh does not turn and new words do not move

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
