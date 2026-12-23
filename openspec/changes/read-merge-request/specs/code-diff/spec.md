# Spec Delta

## Purpose

Shows changed code so that a reviewer sees what is different, why it matters and what was said about it.

## ADDED Requirements

### Requirement: Diff with marked words
The system SHALL show a changed code file as a diff with line numbers, a plus or minus sign, syntax colors and marked words.

#### Scenario: Changed line
- **WHEN** only a part of a line changed
- **THEN** that part is marked more strongly than the rest of the line

#### Scenario: Unknown language
- **WHEN** there are no syntax colors for a file type
- **THEN** the diff is shown without syntax colors

#### Scenario: Long line
- **WHEN** a line does not fit
- **THEN** it wraps, and the wrapped part starts at the indentation of the line

### Requirement: Two layouts
The system SHALL offer a side-by-side and an inline layout, and SHALL remember the choice.

#### Scenario: Switch layout
- **WHEN** the user chooses inline and opens another file
- **THEN** that file is also shown inline

#### Scenario: Narrow window
- **WHEN** the window is 1200 pixels wide or less
- **THEN** the diff opens inline and the reviewer can still switch layouts
- **AND** changing the layout in a narrow window leaves the wide window preference intact

### Requirement: More lines around a change
The system SHALL let the user show more unchanged lines above and below each change, up to the whole file.

#### Scenario: Show lines above
- **WHEN** the user chooses to show 10 lines above a change that starts at line 31
- **THEN** lines 21 to 30 are added above it, and the lines on screen do not move

#### Scenario: Hidden lines
- **WHEN** 579 unchanged lines between two pieces of code are hidden
- **THEN** one quiet row between them says "579 unchanged lines", and choosing that text shows them all
- **AND** under the line numbers, an arrow down beside the piece above and an arrow up beside the piece below each show 10 more lines of that piece
- **AND** the row looks like text until the pointer or the focus is on a button, and a screen reader hears what each button does and the number of lines once

#### Scenario: A few hidden lines
- **WHEN** 10 lines or fewer are hidden
- **THEN** the row has one button, which shows them all

#### Scenario: Hidden lines at the top or the end of a file
- **WHEN** more than 10 lines are hidden before the first change or after the last one
- **THEN** the row has only the arrow away from that change, and the text that shows them all

### Requirement: Attention lines
The system SHALL show the reason from the reading order at the lines it is about.

#### Scenario: Step with lines
- **WHEN** a step names lines 32 to 38
- **THEN** the reason is shown at those lines, with the level and the text "from the description"

#### Scenario: Lines outside the diff
- **WHEN** a step names lines that are not changed
- **THEN** those lines are added to the diff

### Requirement: Comments in the diff
The system SHALL show existing comment threads below the line they belong to.

#### Scenario: Resolved thread
- **WHEN** a thread is resolved
- **THEN** it is shown as one line, and the user can open it

#### Scenario: Thread on several lines
- **WHEN** a thread belongs to lines 36 to 41
- **THEN** it is shown below line 41 with the text "Lines 36 to 41", and those line numbers are marked

#### Scenario: Several threads on the same line
- **WHEN** a line has more than one thread
- **THEN** every thread is shown below that line, oldest first, each with its own state

#### Scenario: Line no longer exists
- **WHEN** a thread belongs to a line that is no longer in the diff
- **THEN** the thread is shown above the diff, with the old line and the text "Outdated thread"

### Requirement: Files without a useful diff
The system SHALL say so when a file cannot be shown as a diff.

#### Scenario: Binary file
- **WHEN** a file is binary
- **THEN** the old and the new size are shown, and for an image both versions can be shown

#### Scenario: Too large
- **WHEN** GitLab does not return the diff of a file because of its size
- **THEN** the system says so and offers to load both versions and compare them on the computer

#### Scenario: Generated file
- **WHEN** a file is marked as generated in `.gitattributes`, or is a known lock file
- **THEN** the diff is closed, with the number of changed lines, and the user can open it

#### Scenario: Only moved
- **WHEN** a file was renamed and its content is the same
- **THEN** the old and the new path are shown instead of a diff
