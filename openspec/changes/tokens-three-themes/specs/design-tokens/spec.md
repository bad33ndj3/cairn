# Spec Delta

## Purpose

Every screen of cairn takes its colours and sizes from one set of design tokens. This spec says which themes exist, which one the app opens in, and how much contrast each theme guarantees.

## ADDED Requirements

### Requirement: Three themes
The system SHALL have exactly three themes: `oled` (Black), `light` (Light) and `lavender` (Lavender). Every colour token SHALL have a value in each of them.

#### Scenario: CSS for each theme
- **WHEN** the app is built
- **THEN** the generated CSS has one block for `oled`, one for `light` and one for `lavender`
- **AND** each block sets every colour token

#### Scenario: A value is missing
- **WHEN** a colour token has no value for one of the three themes
- **THEN** `./check` fails and names the token and the theme
- **AND** the build stops with the same names

#### Scenario: A value for an unknown theme
- **WHEN** a colour token has a value for a theme that `tokens.json` does not list
- **THEN** `./check` fails and names the token and the theme

#### Scenario: The old theme is gone
- **WHEN** someone reads `design/tokens.json`
- **THEN** it has no `dark` theme and no value for `dark`

### Requirement: Black is the default
The system SHALL open in the `oled` theme until the user chooses another one. The change `settings-and-first-run` adds the choice.

#### Scenario: Open the app
- **WHEN** the user starts cairn
- **THEN** every screen uses the `oled` values, such as a true black page
- **AND** letters on avatars and status labels are white, and secondary buttons have the `oled` outline

#### Scenario: Nothing chosen
- **WHEN** the user starts cairn and never chose a theme
- **THEN** cairn opens in `oled`

### Requirement: Readable in every theme
The system SHALL reach these contrast ratios in each of the three themes, and `./check` SHALL fail when one is not reached.

#### Scenario: Text
- **WHEN** `./check` runs
- **THEN** `text`, `text-muted`, `accent`, `success`, `danger`, `attention` and `file-test` reach 4.5:1 on `bg`, `bg-bar` and `bg-hover`

#### Scenario: Text on a filled surface
- **WHEN** `./check` runs
- **THEN** `on-action` reaches 4.5:1 on `action`
- **AND** `on-fill` reaches 4.5:1 on every avatar, status and risk fill
- **AND** `on-brand` reaches 4.5:1 on `bg-brand`
- **AND** `text` reaches 4.5:1 on `bg-comment` and on the word-level diff colours

#### Scenario: Code
- **WHEN** `./check` runs
- **THEN** every syntax colour reaches 4.5:1 on `bg`, `bg-bar`, `diff-added-bg` and `diff-removed-bg`

#### Scenario: Change bars
- **WHEN** `./check` runs
- **THEN** `diff-added`, `diff-changed` and `diff-removed` reach 3:1 on `bg`

#### Scenario: Control outlines
- **WHEN** `./check` runs
- **THEN** `outline`, the edge of a secondary button, reaches 3:1 on `bg`, `bg-bar` and `bg-hover`
- **AND** the focus ring reaches 3:1 where it is drawn: `accent` on `bg`, `bg-bar` and `bg-hover`, and `on-brand` on `bg-brand`

#### Scenario: A pair falls short
- **WHEN** one pair in one theme is below its ratio
- **THEN** `./check` fails and names the theme, both tokens and the ratio it reached

### Requirement: Sizes of the new design
The system SHALL offer size tokens for the new layout: list row 40 px, list row on two lines 48 px, file row 48 px, status bar 32 px, file list 360 px and header 44 px.

#### Scenario: Header
- **WHEN** the user opens any screen
- **THEN** the header size that screens read is 44 px
- **AND** no screen moves in this change, because none reads it yet

#### Scenario: One stroke for icons
- **WHEN** an icon is drawn on a grid of 16, 20 or 24 and shown at any size
- **THEN** its lines are 1.5 px on the screen, from the token `size-icon-stroke`
- **AND** the map in the band and the dotted connectors keep their own lines

#### Scenario: Lines of text on whole pixels
- **WHEN** a screen reads `leading-single`, `leading-tight`, `leading-ui` or `leading-read`
- **THEN** the line of text is a whole number of 4 px, the nearest to 1, 1.3, 1.5 or 1.6 times the text
- **AND** the line of code is not changed

#### Scenario: Hardcoded control height

- **WHEN** a screen uses a nonzero pixel value in height, width, min-height, min-width, top or inset instead of a token
- **THEN** the design check names the file, line and size

### Requirement: One family of controls
The system SHALL draw every button, field and choice from one family. A button is 32 px high, or 28 px inside a row, with corners of 6 px and text of 13 px. A loud button (primary, merge, secondary) is bold; a quiet button is regular with a soft fill and a soft edge. A field is as high as a button and has the edge colour `outline`. A choice of a few is one edged group as high as a button.

#### Scenario: One family of buttons
- **WHEN** the user looks at the list, the conversation, a file or Settings
- **THEN** every button is 32 or 28 px high with corners of 6 px
- **AND** only primary, merge and secondary buttons are bold

#### Scenario: Fields like buttons
- **WHEN** a text field of one line stands on the screen
- **THEN** it is 32 px high, has corners of 6 px and the edge colour `outline`

#### Scenario: One control to pick one of a few
- **WHEN** the screen offers a choice of a few, such as "Reading order" or "File tree", or "Side by side" or "Inline"
- **THEN** the choices stand in one edged group of 32 px high, and the chosen one has a line in the accent colour under it

#### Scenario: A word that does something
- **WHEN** a word that does something stands alone, such as "Show pipeline #12"
- **THEN** it is a quiet button of at least 24 px high without an underline
- **AND** inside a sentence it keeps its underline
