# Spec Delta

## Purpose

Lets the user decide whether cairn may read aloud, choose a voice, and change that choice later, without anything being downloaded or enabled behind their back.

## ADDED Requirements

### Requirement: Question in the first setup
The system SHALL ask in the first setup whether the user wants cairn to read aloud. The default answer SHALL be no.

#### Scenario: Answer no
- **WHEN** the user answers no or skips the question
- **THEN** nothing is downloaded and no play button is shown
- **AND** the user can turn it on later on the settings page

#### Scenario: Answer yes
- **WHEN** the user answers yes
- **THEN** the system shows the three voices and asks the user to pick one

#### Scenario: Setup done before
- **WHEN** the user finished the first setup before this question existed
- **THEN** the system keeps read aloud off and does not ask again
- **AND** the settings page shows the choice

### Requirement: Choice of voice
The system SHALL offer Kokoro 82M, Voxtral 4B and the macOS voice. Kokoro 82M SHALL be marked as recommended. Each voice SHALL show its download size and one line on how it sounds.

#### Scenario: Kokoro
- **WHEN** the list is shown
- **THEN** Kokoro 82M is first and says "recommended", with its size and "small and fast"

#### Scenario: Voxtral licence
- **WHEN** the list shows Voxtral 4B
- **THEN** it says that the licence allows non-commercial use only
- **AND** it links to the licence

#### Scenario: macOS voice
- **WHEN** the list shows the macOS voice
- **THEN** it says "fast, but a robotic voice" and "nothing to download"

#### Scenario: Voice cannot run here
- **WHEN** a voice cannot run on this computer, for example Kokoro on a computer without Apple silicon
- **THEN** the voice is shown but cannot be picked
- **AND** the system says why

### Requirement: Download after consent
The system SHALL download a voice only after the user picked it, and SHALL show its size first. It SHALL show progress, and the user SHALL be able to cancel.

#### Scenario: Progress
- **WHEN** a voice is downloading
- **THEN** the system shows how much is done and how much is left

#### Scenario: Cancel
- **WHEN** the user cancels a download
- **THEN** the partial files are removed and read aloud stays off

#### Scenario: Download fails
- **WHEN** the download fails or the files do not pass the integrity check
- **THEN** the system says what happened and offers to try again or to pick another voice
- **AND** it does not switch to another voice by itself

#### Scenario: No connection
- **WHEN** there is no internet connection at the moment of the download
- **THEN** the system says so and keeps read aloud off

### Requirement: Same choice in settings
The system SHALL show on the settings page whether read aloud is on, the chosen voice, and the speed. The user SHALL be able to change all three.

#### Scenario: Turn on later
- **WHEN** the user turns read aloud on in settings
- **THEN** the same voice choice and download steps are shown as in the first setup

#### Scenario: Switch voice
- **WHEN** the user picks another voice
- **THEN** the new voice is used from the next play
- **AND** reading that is in progress stops first, and the system says so

#### Scenario: Turn off
- **WHEN** the user turns read aloud off
- **THEN** all play buttons disappear and reading stops
- **AND** downloaded voices stay on the disk until the user removes them

### Requirement: Remove voices
The system SHALL list the downloaded voices with their size on disk, and SHALL let the user remove each one.

#### Scenario: Remove the chosen voice
- **WHEN** the user removes the voice that is chosen
- **THEN** read aloud turns off and the system says so

### Requirement: Choice is remembered
The system SHALL store the choices of this capability on the user's computer, and SHALL use them after a restart without asking again.

#### Scenario: Restart
- **WHEN** the user restarts cairn
- **THEN** read aloud is on or off as before, with the same voice and speed

#### Scenario: Voice files missing
- **WHEN** read aloud is on but the files of the chosen voice are gone
- **THEN** the play button says that the voice is missing and offers to download it again
