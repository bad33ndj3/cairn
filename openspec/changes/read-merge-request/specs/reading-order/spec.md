# Spec Delta

## Purpose

Guides a reviewer through the files of a merge request in a useful order, and remembers what they have viewed.

## ADDED Requirements

### Requirement: Order from the description
The system SHALL use the reading order block in the merge request description when there is one.

#### Scenario: Block with steps
- **WHEN** the block contains ``2. **high** `internal/delivery/worker.go:32-38`: Possible double send.``
- **THEN** `worker.go` has level high and the reason "Possible double send."
- **AND** lines 32 to 38 are pointed out in the diff

#### Scenario: Who wrote it
- **WHEN** a reason from the block is shown
- **THEN** the text "from the description" is shown with it, because the block does not say who wrote it

#### Scenario: File that is not in the block
- **WHEN** the merge request changes a file that the block does not mention
- **THEN** that file comes after the listed files and is marked as not explained

### Requirement: Format of the block
The system SHALL read a block that starts with a line `<!-- cairn:v1 head=<commit> -->` and ends with a line `<!-- /cairn -->`. Every step is one numbered line with a level in bold, a path between backticks with optional lines, a colon and a reason. The order of the lines is the reading order, whatever the numbers say.

#### Scenario: Several lines or ranges
- **WHEN** a path ends with `:12,32-38`
- **THEN** line 12 and lines 32 to 38 of the new version are pointed out

#### Scenario: Path with spaces or a colon
- **WHEN** the path between the backticks contains spaces, or a colon that is not followed by only numbers, commas and dashes
- **THEN** the whole text between the backticks is the path

#### Scenario: Level in capitals
- **WHEN** a level is written as `High` or `HIGH`
- **THEN** it is read as `high`

#### Scenario: Same file twice
- **WHEN** two steps name the same file
- **THEN** the file is listed once, at the first position, with the highest of the two levels and both reasons at their own lines

#### Scenario: Renamed or deleted file
- **WHEN** a step names the old or the new path of a renamed file, or the path of a deleted file
- **THEN** the step belongs to that file

#### Scenario: Step that cannot be read
- **WHEN** a step has an unknown level, has no reason or names a file that is not changed
- **THEN** the system skips that step, uses the other steps and shows which step was skipped and why

#### Scenario: Lines that do not exist
- **WHEN** a step names lines that are not in the new version of the file
- **THEN** the reason is shown at the top of the file

#### Scenario: Two blocks
- **WHEN** the description contains more than one block
- **THEN** the first block is used and the system shows a warning

#### Scenario: Empty, unfinished or newer block
- **WHEN** a block has no steps that can be read, has no end line, or has another version than `v1`
- **THEN** the system makes its own order and shows a warning

### Requirement: Four levels
The system SHALL support the levels `high`, `medium`, `low` and `skip`.

#### Scenario: Level is shown
- **WHEN** a file has a level
- **THEN** the level is shown as a word, not only as a color

#### Scenario: Skipped file
- **WHEN** a file has level `skip`
- **THEN** it stays in the list and can be opened, and it counts as a file to view

### Requirement: Order without a block
The system SHALL make its own order when the description has no block that can be used. OpenSpec files come first: proposal, specs, design, tasks. The other files follow by path.

#### Scenario: OpenSpec change with code
- **WHEN** there is no block and the merge request contains an OpenSpec change and code
- **THEN** the order is proposal, specs, design, tasks, code

#### Scenario: Two OpenSpec changes
- **WHEN** the merge request contains two OpenSpec changes
- **THEN** all files of the first change by name come before the files of the second change

#### Scenario: Archived change
- **WHEN** the merge request moves an OpenSpec change to the archive
- **THEN** files in `openspec/specs/` come first, and files that only moved come last

#### Scenario: Only code
- **WHEN** there is no block and no OpenSpec file
- **THEN** the files are listed by path, without levels

### Requirement: Outdated order
The system SHALL warn when the order was written for another commit than the latest one.

#### Scenario: New commit after the block
- **WHEN** the commit in the block is not the latest commit of the merge request
- **THEN** the order is still used, with a warning that names the commit and says how many commits are newer

#### Scenario: Reading with the file list hidden
- **WHEN** the reading order is outdated and the file list is hidden
- **THEN** the warning remains visible above the file

#### Scenario: Commit is gone after a rebase
- **WHEN** the commit in the block is no longer part of the branch
- **THEN** the order is still used, with a warning that it may be outdated

### Requirement: File tree
The system SHALL let the user switch between the reading order and a file tree. A file keeps its number in the tree.

#### Scenario: Long path
- **WHEN** a path does not fit
- **THEN** it is shortened and the full path can still be read and copied

#### Scenario: Test file
- **WHEN** a file is a test file
- **THEN** its name has its own color in the order and in the tree

#### Scenario: Open threads in a file
- **WHEN** a file has open threads
- **THEN** the number of open threads is shown at the file

### Requirement: Room to read in a narrow window
The system SHALL hide the file list when the window is 1200 pixels wide or less, so the text keeps its width. The user can show and hide it.

#### Scenario: Narrow window
- **WHEN** a file or the conversation is open in a window of 1200 pixels wide or less
- **THEN** the file list is hidden, and "Files, 0 of 8 viewed" above the file or under the description shows it again
- **AND** "Hide" in the list hides it, and focus goes to the button that brings it back
- **AND** that choice counts only for a narrow window: a wide window shows the list again

### Requirement: Large merge requests
The system SHALL group the files by level when a merge request has more than 50 changed files. Files with level high and medium form the first group, the other files form the second group, and skipped files come last. The reading order has no groups by folder: folders are shown only in the file tree.

#### Scenario: Open a large merge request
- **WHEN** a merge request has 87 changed files
- **THEN** only the first group is open, and each group shows its number of files and viewed files

#### Scenario: Grouping and reading order
- **WHEN** the reviewer chooses the next unread file in a grouped list
- **THEN** the reading order still determines which file opens and its group expands

#### Scenario: Large merge request without levels
- **WHEN** a merge request with more than 50 files has no levels
- **THEN** the files form one group in the reading order, without groups by folder, and that group is open
- **AND** the file tree shows their folders

### Requirement: Return to the same place
The system SHALL remember the place where the user was reading: the file, the line or block, and its position in the window. It SHALL remember this for each merge request, also after a restart. The place is separate from the viewed marks.

#### Scenario: Look something up and go back
- **WHEN** the user goes from a sentence in a spec to a code file or a thread, and chooses back
- **THEN** the same sentence is at the same position in the window
- **AND** the visited file is not marked as viewed

#### Scenario: Interrupted review
- **WHEN** the user closes cairn halfway a file, opens it again and chooses to continue
- **THEN** the same file opens at the same line or block
- **AND** exactly the files that the user marked as viewed are marked

#### Scenario: One list for all files
- **WHEN** the user goes from a Markdown file to a code file
- **THEN** both show the same list with the same viewed marks

#### Scenario: Place has changed
- **WHEN** a new commit changed or removed the line or block where the user stopped
- **THEN** the file opens at the nearest line or block that still exists, and the system says that the text changed

#### Scenario: File is gone
- **WHEN** the file where the user stopped is no longer part of the merge request
- **THEN** the conversation offers to continue at the first file that is not viewed

### Requirement: Viewed files
The system SHALL let the user mark a file as viewed, and SHALL remember this after a restart.

#### Scenario: Viewed and next
- **WHEN** the user marks a file as viewed and goes on
- **THEN** the next file in the order that is not viewed opens

#### Scenario: Earlier file left unread
- **WHEN** the reviewer marks the last file in the order as viewed and earlier files remain unread
- **THEN** the first unread file opens, even if it uses a different reader

#### Scenario: Incomplete file list
- **WHEN** GitLab reports a truncated file list or a page could not be fetched
- **THEN** the system says the list is incomplete and keeps the available files readable
- **AND** it never reports that all files are viewed

#### Scenario: All files viewed
- **WHEN** the file list is complete and every file is marked as viewed
- **THEN** the system says that all files are viewed and how many threads are still open

#### Scenario: Continue later
- **WHEN** the user opens the same merge request again
- **THEN** viewed files are still marked
- **AND** the conversation offers to continue at the place where the user stopped, or at the first file that is not viewed when there is no such place

#### Scenario: File changed after viewing
- **WHEN** a new commit changes the diff of a viewed file
- **THEN** the mark is removed and the file shows "Changed since you viewed it"

#### Scenario: Rebase without changes
- **WHEN** the branch is rebased and the diff of the file stays the same
- **THEN** the file stays marked as viewed
