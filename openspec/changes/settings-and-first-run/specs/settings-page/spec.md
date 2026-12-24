# Spec Delta

## Purpose

One page for every choice the user can make in cairn: how it looks, how a review opens, which account it uses and which projects show up.

## ADDED Requirements

### Requirement: A page for settings
The system SHALL show "Merge requests" and "Settings" in the band outside a merge request. Settings SHALL open a page with Theme, Text size, Open files in, Code changes, Accounts, Projects, Reading order from your agent and Version.

#### Scenario: Open settings
- **WHEN** the user chooses Settings in the band
- **THEN** the settings page shows, and Settings is marked as the current place
- **AND** "Merge requests" goes back to the list

#### Scenario: In a merge request
- **WHEN** a merge request is open
- **THEN** the band shows the way back to the merge requests, not the Settings button

### Requirement: Choose a theme
The system SHALL offer Black (`oled`), Light (`light`) and Lavender (`lavender`) as cards with a small preview in the colours of each. Black SHALL be the theme when the user never chose one.

#### Scenario: Pick a theme
- **WHEN** the user picks Light
- **THEN** every screen uses the Light colours at once, without a restart
- **AND** the Light card is marked as chosen

#### Scenario: Theme after a restart
- **WHEN** the user picked Lavender and starts cairn again
- **THEN** cairn opens in Lavender

#### Scenario: Unknown stored theme
- **WHEN** the stored theme is an id that cairn does not know, such as the old `dark`
- **THEN** cairn opens in Black

### Requirement: Text size
The system SHALL offer three text sizes, Normal, Large and Larger, that apply to all text, also code and comments, with an example sentence beside the choice.

#### Scenario: Larger text
- **WHEN** the user picks Larger
- **THEN** all text grows at once, without a restart, and the example sentence shows the new size
- **AND** code lines grow with the text, so both sides of a diff stay level

#### Scenario: Text size after a restart
- **WHEN** the user picked Large and starts cairn again
- **THEN** the text is Large

#### Scenario: Unknown stored text size
- **WHEN** the stored text size is a value that cairn does not know
- **THEN** the text is Normal

### Requirement: Review choices
The system SHALL show and change the same choices for the file list (Reading order or File tree) and for code changes (Side by side or Inline) that the review keeps.

#### Scenario: Choice made while reading
- **WHEN** the user chose Inline while reading a file
- **THEN** the settings page shows Inline as the choice

#### Scenario: Choice made on the page
- **WHEN** the user picks File tree on the settings page and opens a merge request
- **THEN** the file list shows the tree

### Requirement: Account
The system SHALL say that cairn signs in to gitlab.com with its own login in the browser, and SHALL let the user check the connection. A token is never shown.

#### Scenario: Check the connection
- **WHEN** the user chooses "Check connection" and GitLab answers
- **THEN** the page says that the connection works and the name of the signed-in user

#### Scenario: Connection fails
- **WHEN** the user chooses "Check connection" and GitLab does not answer, or the login ended
- **THEN** the page says what is wrong in the words cairn uses elsewhere, and nothing else changes

#### Scenario: Not signed in
- **WHEN** nobody is signed in
- **THEN** the account row says so and offers "Sign in with GitLab"

### Requirement: Projects
The system SHALL list the projects of the last list of merge requests, each with its number of open merge requests and a switch. A project that is turned off SHALL leave the list of merge requests at the next check. The choice SHALL stay after a restart.

#### Scenario: Turn off a project
- **WHEN** the user turns off a project and goes back to the merge requests
- **THEN** after the next check no row of that project shows, and the counts and filters leave it out

#### Scenario: Turn it on again
- **WHEN** the user turns the project on again
- **THEN** its rows come back at the next check, and the project stays in the settings list while it is off

#### Scenario: No list yet
- **WHEN** cairn has not read a list of merge requests yet
- **THEN** the projects part says that the projects show up after the first check

### Requirement: Copy the skill
The system SHALL say that cairn uses no AI itself, and SHALL offer the reading order skill as text to copy.

#### Scenario: Copy
- **WHEN** the user chooses "Copy skill"
- **THEN** the text of the skill is on the clipboard, and the button shows a check mark for a moment

### Requirement: Which cairn this is
The system SHALL show at the end of the settings page which build of cairn runs: the version tag when it was built from exactly that tag, and the commit in every other case.

#### Scenario: Release
- **WHEN** cairn was built from the tag `v0.3.1` without changes
- **THEN** the page shows `v0.3.1` and says that it is a release

#### Scenario: Other build
- **WHEN** cairn was built from another commit, or files were changed after the commit
- **THEN** the page shows the commit, says that it is not a release, and names changes that are not in a commit

#### Scenario: Check for updates
- **WHEN** the user chooses "Check for updates" beside the version
- **THEN** cairn does the same as "Check for Updates…" in the menu, and the quiet line says what it found
