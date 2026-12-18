# Spec Delta

## Purpose

Lets the user open cairn from the Dock as a normal Mac app, with the same reviews and pending comments as before.

## ADDED Requirements

### Requirement: Build the app
The system SHALL make `cairn.app` for this Mac with one command, in a folder that git ignores.

#### Scenario: Build
- **WHEN** the user runs `npm run mac` in a checkout
- **THEN** the folder `out/cairn.app` holds an app called cairn, with the cairn logo as icon
- **AND** the app is signed ad hoc and macOS finds no damage in it

#### Scenario: Not a Mac
- **WHEN** the command runs on another system
- **THEN** it stops and says that it only works on a Mac

#### Scenario: Small drawing
- **WHEN** the icon is shown at 16 pixels
- **THEN** it uses the simple drawing of the logo, so the stones stay readable

### Requirement: Install by hand
The system SHALL leave the installation in `/Applications` and the place in the Dock to the user.

#### Scenario: Building changes nothing outside the checkout
- **WHEN** the user runs `npm run mac`
- **THEN** nothing outside the checkout changes, apart from a temporary folder that is removed again

### Requirement: Start from Finder
The system SHALL work when Finder starts it, with a `PATH` of only `/usr/bin:/bin:/usr/sbin:/sbin`.

#### Scenario: Sign in without glab
- **WHEN** the app starts from Finder on a computer without `glab`
- **THEN** the start screen offers "Sign in with GitLab", and nothing asks for `glab`

#### Scenario: glab in a usual place
- **WHEN** the user uses the `glab` route, and `glab` is in a folder such as `/opt/homebrew/bin`
- **THEN** cairn finds it and uses it

#### Scenario: glab is not there
- **WHEN** the user uses the `glab` route, and cairn cannot find `glab`
- **THEN** cairn says that it needs `glab` and cannot find it, and says how to install it
- **AND** the link in the text field is kept

### Requirement: Same data as `npm start`
The system SHALL use the data folder of `npm start`, so stored reviews and pending comments stay.

#### Scenario: Go from `npm start` to the app
- **WHEN** the user has a review with a pending comment from `npm start`, and opens the app
- **THEN** the merge request is in the recent list, and the pending comment is still there

#### Scenario: The login cannot be read
- **WHEN** the app cannot read the stored login, or the user does not allow it
- **THEN** cairn asks the user to sign in again
- **AND** stored reviews and pending comments stay

### Requirement: One copy for each data folder
The system SHALL run one copy for each data folder, so text cannot be sent twice.

#### Scenario: Started again
- **WHEN** cairn is started while a copy with the same data folder is open
- **THEN** the new copy stops, and the window of the open copy comes forward

#### Scenario: Another data folder
- **WHEN** cairn is started with another data folder, for example by a test
- **THEN** both copies run next to each other

### Requirement: Fewer powers in the program
The system SHALL turn off the switches of Electron that the app does not need.

#### Scenario: No plain Node.js
- **WHEN** the app is started with `ELECTRON_RUN_AS_NODE` or `NODE_OPTIONS` in its environment, or with `--inspect`
- **THEN** these have no effect
