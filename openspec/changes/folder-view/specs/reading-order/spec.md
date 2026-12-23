# Spec Delta

## ADDED Requirements

### Requirement: Two views of the file list
The system SHALL show the file list in one of two views: "Reading order" and "File tree". Two buttons at the top of the list switch between them. The reading order decides which file comes next in both views. Both views show the same files, numbers and viewed marks.

#### Scenario: Switch to the tree
- **WHEN** the user chooses "File tree" in a merge request with 8 files
- **THEN** the same 8 files are shown inside their folders, each with its number from the reading order
- **AND** the open file stays open and is the current row in the tree

#### Scenario: Open file in the tree
- **WHEN** the tree is shown and a file is open
- **THEN** a short bar in the accent colour stands before its row and its name is bold
- **AND** the row has no fill, and is as high as the row of a file that is not open

#### Scenario: Not explained in the tree
- **WHEN** the tree is shown and a file is not in the reading order block of the description
- **THEN** its row says "not explained", also to a screen reader

#### Scenario: Problems with the reading order in the tree
- **WHEN** the tree is shown and the reading order has a warning or skipped steps
- **THEN** the warning and the skipped steps stay visible above the tree

#### Scenario: Next file in the tree
- **WHEN** the tree is shown and the user chooses "Viewed, next" or presses `v`
- **THEN** the next file in the reading order that is not viewed opens, wherever it is in the tree

#### Scenario: View is remembered
- **WHEN** the user chooses "File tree", closes cairn and opens another merge request
- **THEN** the file list shows the tree

#### Scenario: First time
- **WHEN** the user has never chosen a view
- **THEN** the file list shows the reading order

#### Scenario: Narrow window with the tree
- **WHEN** the tree is shown and the window is 1200 pixels wide or less
- **THEN** the list is hidden as in "Narrow window", and showing it again shows the tree

#### Scenario: Only the changes since your review
- **WHEN** the user shows only the changes since their review
- **THEN** the tree holds only the files in that view
- **AND** the files that are no longer in the merge request stay in their own section below the tree

#### Scenario: Stored version without a connection
- **WHEN** GitLab does not answer and cairn shows the stored version
- **THEN** both views work with the files of that version

### Requirement: Folders in the file tree
The system SHALL place each changed file in its folders. Folders come before files, and both are sorted by name. A folder that holds only one subfolder and no files is joined with it into one row.

#### Scenario: Nested folders
- **WHEN** the merge request changes `src/delivery/worker.go` and `src/delivery/retry/limit.go`
- **THEN** the folder `src/delivery` holds the folder `retry` first and then `worker.go`
- **AND** each level is indented one step further than its folder

#### Scenario: Folder with one subfolder
- **WHEN** `openspec/changes/retry-parcels` holds all changed files under `openspec`
- **THEN** it is one folder row named `openspec/changes/retry-parcels`

#### Scenario: File in the top folder
- **WHEN** the merge request changes `README.md` at the top of the repository
- **THEN** `README.md` stands after the folders, without a folder row above it

#### Scenario: Renamed or deleted file
- **WHEN** a file is renamed or deleted
- **THEN** a renamed file stands in the folder of its new path and a deleted file in the folder of its old path
- **AND** the row says "renamed" or "deleted", as in the reading order

#### Scenario: Strange folder name
- **WHEN** a folder or file name contains text such as `<b>` or a very long word
- **THEN** it is shown as plain text, is shortened when it does not fit, and the full path can still be read

### Requirement: Open and close folders
The system SHALL let the user open and close each folder. The folders of the open file are always open, so the current file is visible.

#### Scenario: First look
- **WHEN** the tree is shown for a merge request with 50 files or fewer
- **THEN** all folders are open

#### Scenario: Large merge request in the tree
- **WHEN** the tree is shown for a merge request with 87 files
- **THEN** only the folders of the open file are open, and after the conversation also those of the first file that is not viewed

#### Scenario: Open file in a closed folder
- **WHEN** a file in a closed folder opens, by `v`, "Continue at", a link or Back
- **THEN** its folders open and its row scrolls into view

#### Scenario: Closed folder stays closed
- **WHEN** the user closes a folder and opens a file in another folder
- **THEN** the closed folder stays closed while the merge request is open

### Requirement: Viewed per folder
The system SHALL show for each folder how many of its files are viewed, counting the files in its subfolders too. A closed folder also shows the open threads and the comments of the user inside it.

#### Scenario: Count in a folder
- **WHEN** 2 of the 5 files in `src/delivery` are viewed
- **THEN** the folder shows "2 of 5 viewed"

#### Scenario: Folder fully viewed
- **WHEN** every file in a folder is viewed and the file list is complete
- **THEN** the folder shows a tick and "5 of 5 viewed"

#### Scenario: File changed after viewing in a folder
- **WHEN** a new commit changes a viewed file in a folder
- **THEN** the count of the folder goes down by one and the tick goes away

#### Scenario: Incomplete file list in the tree
- **WHEN** GitLab reports a truncated file list or a page could not be fetched
- **THEN** no folder shows a tick, and the list says that it is incomplete

#### Scenario: Threads in a closed folder
- **WHEN** a closed folder holds 3 open threads and a pending comment
- **THEN** the folder row shows the 3 open threads and "Pending"

### Requirement: Keys in the file tree
The system SHALL let the user move through the tree, open and close folders and open files with only the keyboard. The tree is one stop for Tab. The other keys of cairn keep working while the focus is in the tree.

#### Scenario: One stop for Tab
- **WHEN** the user presses Tab into the tree
- **THEN** the focus goes to the current file, or to the first row when no file is open
- **AND** the next Tab leaves the tree

#### Scenario: Move with the arrows
- **WHEN** the focus is in the tree
- **THEN** Down and Up go to the next and previous visible row, Home and End to the first and last row
- **AND** Right opens a closed folder or goes into an open one, and Left closes an open folder or goes to the folder above

#### Scenario: Open a file with the keyboard
- **WHEN** the focus is on a file and the user presses Enter or Space
- **THEN** the file opens and the focus stays on its row in the tree

#### Scenario: Keys of the reader
- **WHEN** the focus is in the tree and the user presses an arrow key
- **THEN** only the tree moves, not the lines or blocks of the open file
- **AND** `v`, `b` and `t` do what they do outside the tree

#### Scenario: Hide and show the tree
- **WHEN** the user hides the list with "Hide" and shows it again
- **THEN** the focus returns to the current file in the tree

### Requirement: Screen reader names in the file tree
The system SHALL give each row of the tree a name that a screen reader reads, with its level in the tree and whether it is open, current or viewed. The state is said in words, not only as a color or a tick.

#### Scenario: Folder row
- **WHEN** VoiceOver reaches the closed folder `src/delivery`
- **THEN** it reads the name, "collapsed", "2 of 5 viewed" and the open threads, and its level in the tree

#### Scenario: File row
- **WHEN** VoiceOver reaches the file `worker.go`
- **THEN** it reads its number, its name, its level such as "high", "viewed" or "not viewed", and whether it is the current file

#### Scenario: Folder opens or closes
- **WHEN** the user opens or closes a folder
- **THEN** VoiceOver reads "expanded" or "collapsed"
