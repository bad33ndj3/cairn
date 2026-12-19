# Spec Delta

## Purpose

Keeps cairn calm and readable for long sessions, and makes the look easy to change in one place.

## ADDED Requirements

### Requirement: Three themes
The system SHALL offer a dark, a light and an OLED theme, and SHALL remember the choice.

#### Scenario: Switch theme
- **WHEN** the user picks another theme
- **THEN** all pages, diffs and diagrams use it at once, without a restart

#### Scenario: First start
- **WHEN** the user did not choose a theme yet
- **THEN** the dark or light setting of the computer is used

#### Scenario: OLED
- **WHEN** the OLED theme is active
- **THEN** the background of the page is true black

### Requirement: Design tokens
The system SHALL take every color, text size, line height, space, radius and shadow from one token file. Each color token has a value for every theme.

#### Scenario: Loose value
- **WHEN** a component uses a color, text size, line height, space, radius or shadow that is not a token
- **THEN** the check in CI fails and names the file and the line

#### Scenario: Change a token
- **WHEN** the value of a token changes in the token file
- **THEN** every component that uses it changes, without editing the component

#### Scenario: Missing theme value
- **WHEN** a color token has no value for one of the themes
- **THEN** the check in CI fails and names the token

### Requirement: Readable contrast
The system SHALL give text a contrast of at least 4.5 to 1 against its background in every theme, also on marked words in a diff.

#### Scenario: Token pairs
- **WHEN** a text color and a background that are used together are below 4.5 to 1 in one theme
- **THEN** the check in CI fails and names the two tokens and the theme

### Requirement: Text size
The system SHALL offer three text sizes that apply to all text, also code and comments. In the normal size no text is smaller than 13 pixels.

#### Scenario: Larger text
- **WHEN** the user chooses the largest text size in a window of 1440 pixels wide
- **THEN** all text grows and no text is cut off or overlaps

### Requirement: Keyboard
The system SHALL let the user do everything with the keyboard, and SHALL always show which control has focus.

#### Scenario: Read without a mouse
- **WHEN** the user is in a file
- **THEN** there are keys for the next and previous file, the next and previous change, viewed, and the list of keys

#### Scenario: Long file
- **WHEN** the user moves with Tab
- **THEN** the lines or blocks of a file are one stop, and the arrow keys move inside it

#### Scenario: Typing
- **WHEN** the focus is in a text field
- **THEN** letters are typed and do not work as shortcuts
