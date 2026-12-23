# Spec Delta

## Purpose

Lets the user listen to a Markdown file or a merge request description instead of reading it, with the same controls everywhere, and without text leaving the computer.

## ADDED Requirements

### Requirement: Play a page aloud
The system SHALL show a play button on every Markdown file and on every merge request description when read aloud is on. Pressing it SHALL read the page from the top, or from the selected paragraph.

#### Scenario: Start at the top
- **WHEN** the user presses play on a page
- **THEN** reading starts with the first paragraph

#### Scenario: Start from a selection
- **WHEN** the user selects text in a paragraph and presses "read from here"
- **THEN** reading starts at that paragraph and continues to the end

#### Scenario: Off
- **WHEN** read aloud is off
- **THEN** no play button is shown

#### Scenario: Never by itself
- **WHEN** a page opens, or the user moves to another file
- **THEN** nothing is read unless the user pressed play

### Requirement: What is read
The system SHALL read what a person sees as text: headings, paragraphs, lists, quotes, link text and the text of images. It SHALL say "code block, skipped" for a code block, "diagram, skipped" for a diagram, and read a table row by row, naming the column of each cell.

#### Scenario: Link
- **WHEN** a paragraph holds a link
- **THEN** the words of the link are read and the address is not

#### Scenario: Image
- **WHEN** an image has a text description
- **THEN** the description is read after the word "image"
- **AND** an image without one is skipped

#### Scenario: Raw HTML
- **WHEN** the text holds raw HTML
- **THEN** it is shown and read as plain text, never run

#### Scenario: Very long page
- **WHEN** a page is longer than the limit of the system
- **THEN** the system reads up to the limit and says where it stopped

### Requirement: Controls
The system SHALL let the user pause, continue, stop, jump to the next or previous paragraph, and change the speed between 0.75 and 1.5 times, with the mouse and with the keyboard.

#### Scenario: Pause and continue
- **WHEN** the user pauses and continues
- **THEN** reading continues at the same word

#### Scenario: Speed
- **WHEN** the user changes the speed while reading
- **THEN** the next paragraph uses the new speed and the choice is remembered

#### Scenario: Keyboard
- **WHEN** a page is open
- **THEN** there are keys for play or pause, stop, and next and previous paragraph, and they are in the list of keys

#### Scenario: Another file
- **WHEN** the user opens another file or merge request while reading
- **THEN** reading stops

### Requirement: Smooth start
The system SHALL start speaking while the rest of the page is still being prepared, and SHALL keep the speech free of gaps when the computer is fast enough.

#### Scenario: Long page
- **WHEN** the user presses play on a page of 3,000 words with Kokoro on an Apple M1 Pro
- **THEN** speaking starts within 5 seconds and runs to the end without gaps

#### Scenario: Too slow
- **WHEN** the voice makes speech slower than it plays
- **THEN** the system shows that it is preparing the next paragraph, and carries on when it is ready
- **AND** the settings page says that this voice is slow on this computer

### Requirement: Stays on the computer
The system SHALL make all speech on the user's computer. It SHALL NOT send text, and SHALL NOT keep audio after it was played.

#### Scenario: No network
- **WHEN** the computer is offline and a voice is downloaded
- **THEN** reading works in the same way

#### Scenario: No audio left behind
- **WHEN** reading stops or cairn quits
- **THEN** no audio of the page is left on the disk

### Requirement: Failure while reading
The system SHALL stop and say what went wrong when a voice fails, and SHALL leave the page and the reading place unchanged.

#### Scenario: Voice stops working
- **WHEN** the voice process stops in the middle of a page
- **THEN** reading stops, the system says so, and play can be pressed again

#### Scenario: Not enough memory
- **WHEN** the chosen voice cannot start because the computer has too little free memory
- **THEN** the system says so and suggests another voice

### Requirement: Highlight the spoken word
The system SHALL highlight the word that is being spoken, and keep it in view while the user does not scroll. This is a nice to have: the other requirements do not depend on it.

#### Scenario: Word timing
- **WHEN** the chosen voice gives the time of each word
- **THEN** the spoken word is highlighted, in a color that has the contrast of the theme

#### Scenario: No word timing
- **WHEN** the chosen voice does not give word times
- **THEN** the paragraph that is spoken is marked instead

#### Scenario: User scrolls
- **WHEN** the user scrolls away while reading
- **THEN** the page does not jump back, and a button brings the spoken word into view

#### Scenario: Reduced motion
- **WHEN** the computer asks for less motion
- **THEN** the page jumps to the spoken word without scrolling animation
