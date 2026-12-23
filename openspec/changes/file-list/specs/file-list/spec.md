# Spec Delta

## Purpose

The list of changed files beside an open file, in the Files tab. It shows the reading order as a trail, says why each file matters, and shows how far the user is.

## ADDED Requirements

### Requirement: Rows of the reading order
The system SHALL show each file of the reading order as a row of two lines: the file name on the first, the reason from the reading order on the second. A file without a reason SHALL show its folder on the second line. The number of the file SHALL stand before the name.

#### Scenario: Nine files with a reading order
- **WHEN** a merge request of 9 files has a reading order that gives a reason for 6 of them
- **THEN** those 6 rows show their reason on the second line
- **AND** the other 3 rows show their folder on the second line, under the heading "Not in the reading order, not explained"

#### Scenario: No reading order
- **WHEN** the description has no reading order
- **THEN** the files are listed in the order of cairn, each with its folder on the second line, and no row has a reason

#### Scenario: Several reasons
- **WHEN** a file has two reasons in the reading order
- **THEN** the second line shows the first reason and the tooltip shows both

### Requirement: Stones
The system SHALL mark each row with a stone. The stone of the open file SHALL have a ring around it, of a viewed file SHALL be filled, of a file with level skip dotted, and of a file with level high amber. Only one of these shows: open, then viewed, then skip, then high. A line SHALL join the stones of one list. The risk word "high" or "skip" SHALL stand on the right of the row, so the level is not shown only as a color.

#### Scenario: Stones
- **WHEN** file 1 is viewed, file 2 is open, file 3 has level high and file 4 has level skip
- **THEN** the stones are filled, a ring, amber and dotted
- **AND** rows 3 and 4 say "high" and "skip"

#### Scenario: Viewed file with high risk
- **WHEN** a file with level high is viewed
- **THEN** its stone is filled and the row still says "high"

### Requirement: Row of the open file
The system SHALL show the open file by the ring around its stone and a bold name. Its row SHALL have no fill and no line at its side: only the row under the pointer has a fill. Its row SHALL be as high as when the file is not open. An open file that is viewed SHALL keep its stone filled inside the ring.

#### Scenario: Stone of the open file
- **WHEN** the user opens file 2
- **THEN** its stone has a ring around it and its name is bold
- **AND** its row has no fill and no line at its side, and is as high as before
- **AND** its row gets a fill while the pointer is on it

#### Scenario: Open and viewed file
- **WHEN** the open file is viewed
- **THEN** its stone is filled inside the ring

### Requirement: Long names and folders
The system SHALL cut a file name longer than 30 characters in the middle, so its start and end both show, and SHALL cut a long folder at the start, so the part next to the file shows. A tooltip SHALL show the full path and every reason of the file. It SHALL show on hover and when the row gets the focus from the keyboard, and Escape SHALL close it.

#### Scenario: Long path
- **WHEN** a file is called `worker_with_exponential_backoff_and_dead_letter_handling.go` in `services/hooks-api/internal/delivery/workers/background`
- **THEN** the row shows a name of 30 characters with "…" in the middle and a folder that starts with "…"
- **AND** hovering over the row shows the full path in a tooltip

#### Scenario: Tooltip on keyboard focus
- **WHEN** the user moves to a row with Tab
- **THEN** the tooltip with the full path shows, and the row names it as its description
- **AND** Escape closes the tooltip and the focus stays on the row

#### Scenario: Click with the mouse
- **WHEN** the user clicks a row
- **THEN** the file opens and no tooltip stays behind

### Requirement: Head of the list
The system SHALL show above the rows a switch between "Reading order" and "File tree", a "Hide" button, the number of viewed files and the number of files with level high.

#### Scenario: Head of the list
- **WHEN** the reading order has 3 files with level high and the user viewed 2 of 9 files
- **THEN** the head says "2 of 9 viewed" and "3 high"

#### Scenario: Nothing high
- **WHEN** no file has level high
- **THEN** the head says only how many files are viewed

### Requirement: Width of the list
The system SHALL show the list 360 pixels wide. Under 1100 pixels it SHALL be 280 pixels wide and show the reason on one line; the full reason stays in the tooltip.

#### Scenario: Wide window
- **WHEN** the window is 1440 pixels wide
- **THEN** the list is 360 pixels wide and a long reason takes two lines at most

#### Scenario: Narrow window
- **WHEN** the window is 1000 pixels wide and the user shows the list
- **THEN** the list is 280 pixels wide and each reason takes one line

### Requirement: States above the list
The system SHALL show a card above the rows when the reading order has a problem the user should know about: an icon, what happened, and what the user can do. No reading order is not a problem, so for that one folded line SHALL be enough.

#### Scenario: Order written for an older commit
- **WHEN** the reading order names a commit and 1 newer commit exists
- **THEN** a card above the rows says "This order was written for" with the commit, and "There is 1 newer commit, so it can be out of date."
- **AND** the files still show in the order of the description
- **AND** with the list hidden, the card stands above the file
- **AND** on the conversation, the card stands under the button that starts the order

#### Scenario: No reading order in the description
- **WHEN** the description has no reading order block
- **THEN** one quiet line above the rows says "No reading order", as high as a small control, and "Get the skill" is not in the Tab order
- **AND** a click, Enter or Space on the line opens it: it says that there is no reading order in the description and that the files are in cairn's order
- **AND** its button "Get the skill" opens the page of the reading-order skill in the browser
- **AND** the same line folds it again, and it always starts folded

### Requirement: The bar above a file
The system SHALL show one bar above every file. Its last group SHALL stand at the right end of its first row, in this order: "Keys", "Open in GitLab", and "Viewed, next". What only some files have, such as "Side by side" and "Inline" or "Show old text", SHALL stand before that group. The path SHALL start at the left and may wrap.

#### Scenario: Viewed, next in one place
- **WHEN** the user goes from a document to a file of code, to a new file and to a folded file, at 1440, 1000 or 700 px
- **THEN** "Viewed, next" and "Open in GitLab" stand on the same pixel for each of them
- **AND** "Keys" stands on one place where a file has it, and a folded file without "Keys" moves nothing

#### Scenario: The list is hidden
- **WHEN** the user hides the file list
- **THEN** "Viewed, next" stays where it was

#### Scenario: Narrow window
- **WHEN** the window is narrower than 1200 px with the list open, or narrower than 900 px with the list hidden
- **THEN** the buttons take the first row and the path gets a row of its own below them
