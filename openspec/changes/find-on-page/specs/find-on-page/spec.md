# Spec Delta

## Purpose

Lets a reviewer find a word on the page they read, also when that part of the page is folded or not drawn.

## ADDED Requirements

### Requirement: Search bar
The system SHALL open a search bar for the page on the screen with Cmd+F, or Ctrl+F on Linux.

#### Scenario: Open the bar
- **WHEN** the user presses Cmd+F on any screen, also while the focus is in a diff or in a comment field
- **THEN** a bar with a field named "Find on this page" opens and has the focus

#### Scenario: Open it again
- **WHEN** the bar is open and the user presses Cmd+F
- **THEN** the field has the focus and its text is selected

#### Scenario: Close the bar
- **WHEN** the user presses Escape in the bar
- **THEN** the bar and all highlights are gone
- **AND** the focus is back where it was before, or on the line of the match when the old line of the diff is no longer drawn

#### Scenario: Another page
- **WHEN** the user opens another file while the bar is open
- **THEN** the bar keeps the words and counts the matches on the new page
- **AND** the new page does not scroll by itself

### Requirement: What is searched
The system SHALL find text on the whole page on the screen, without a difference between upper and lower case.

#### Scenario: Text of a document
- **WHEN** the user searches for words in a Markdown file, and the case is different or a line ends between the words
- **THEN** the words are found

#### Scenario: Code
- **WHEN** the user searches in a code file
- **THEN** matches in old lines, new lines and unchanged lines are found
- **AND** an unchanged line counts once, also when it stands on both sides

#### Scenario: Comments
- **WHEN** the words stand in a comment, a pending comment or text that is not sent yet
- **THEN** they are found

#### Scenario: Conversation
- **WHEN** the conversation is on the screen
- **THEN** the description and all threads on it are searched

#### Scenario: List of merge requests
- **WHEN** the list of merge requests is on the screen
- **THEN** their titles, numbers and projects are searched

### Requirement: Going through the matches
The system SHALL show the number of the current match and the number of all matches, and let the user go to the next and the previous one.

#### Scenario: First match
- **WHEN** the user types words that stand on the page
- **THEN** the first match from the place the user was reading becomes the current one, and comes on the screen
- **AND** the bar shows its number, such as "3 of 17"

#### Scenario: Next and previous
- **WHEN** the user presses Enter or Cmd+G, or with Shift
- **THEN** the next or the previous match becomes the current one
- **AND** after the last match comes the first one
- **AND** the focus stays in the bar

#### Scenario: Highlight
- **WHEN** there are matches
- **THEN** all matches on the screen are highlighted, and the current one looks different
- **AND** the bar does not cover the current match

#### Scenario: Screen reader
- **WHEN** the current match or the number of matches changes
- **THEN** a screen reader says it when it is done speaking

#### Scenario: Refresh while searching
- **WHEN** new comments arrive while the bar is open
- **THEN** the same match stays the current one, and the page does not move
- **AND** the numbers include the new comments

### Requirement: Text that is not visible
The system SHALL also find text that is folded or not drawn, and show it when the user goes there.

#### Scenario: Folded text
- **WHEN** the current match is in old text, a removed block or a resolved thread that is folded
- **THEN** that part opens and the match is highlighted

#### Scenario: Line that is not drawn
- **WHEN** the current match is in a line far outside the screen of a long diff, or in unchanged lines that are not shown
- **THEN** that line comes on the screen and the match is highlighted

#### Scenario: Diagram or text field
- **WHEN** the current match is in the source of a diagram that is drawn, or in a field the user writes in
- **THEN** the diagram or the field comes on the screen with an outline

#### Scenario: Text field with folded words
- **WHEN** the current match is in text that is not sent and that is folded
- **THEN** the field opens and gets an outline, and the focus stays in the bar

### Requirement: Honest about the result
The system SHALL say "No matches" only when the whole page was searched.

#### Scenario: No matches
- **WHEN** the words are nowhere on the page
- **THEN** the bar says "No matches"

#### Scenario: File that is loading
- **WHEN** the user types while the file on the screen is still loading
- **THEN** the bar says that the file is loading, and goes to the first match when the file is there

#### Scenario: File that cannot be searched
- **WHEN** the file did not load, is not a text file, or stands closed behind a button
- **THEN** the bar says that its text is not searched
- **AND** matches in the comments on that page are still shown

### Requirement: Speed
The system SHALL keep typing smooth in a large diff.

#### Scenario: Large diff
- **WHEN** the user types in the bar while a diff of 50,000 lines is open
- **THEN** the number of matches is there within 100 ms after each key
