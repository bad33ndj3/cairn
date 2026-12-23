# Spec Delta

## Purpose

Lets a reviewer read an edit once when it is the same in many files, and see the files where it is not the same.

## ADDED Requirements

### Requirement: What is the same
The system SHALL group at least 3 files of one step when their removed and added lines are the same, letter for letter and in the same order, with white space, line endings and a missing last line feed. A file without a complete diff SHALL never be in a group. Files that only moved SHALL be a group of their own kind.

#### Scenario: The counted example
- **WHEN** a merge request has 240 handlers with the same edit, and 4 of them differ by a few characters
- **THEN** the step has one row for 236 files, and 4 rows that say "differs"

#### Scenario: Hostile difference
- **WHEN** a file differs by one character, by white space, by the order of its lines, by a move or by its mode
- **THEN** it is not in the group

#### Scenario: Too large
- **WHEN** GitLab does not give the diff of a file in a step with a group
- **THEN** the file stands on its own and says "not compared"

#### Scenario: Only moved
- **WHEN** 20 files of a step only got another path
- **THEN** they are one row "Only moved · 20 files", and its page names every old and new path

#### Scenario: Two steps
- **WHEN** two steps have files with the same edit
- **THEN** each step has its own group, at the place of its first file

### Requirement: An honest page
The page of a group SHALL show every changed line, say how many files have it, name all of them, say that the lines around the edit are not compared, and show what is different in the other files of the step. Every file SHALL open as before, and a button SHALL open one at random.

#### Scenario: Open one at random
- **WHEN** the user chooses "Open one at random"
- **THEN** a file of the group opens on its own, and Back returns to the group

#### Scenario: What is different
- **WHEN** a handler has `offer(parcel, 1)` and the group has another second value
- **THEN** the page shows both lines with the words that differ, and the names of the files

#### Scenario: Comment on the edit
- **WHEN** the user writes a comment on a line of the page
- **THEN** the field names the file that gets the comment, before the user writes

#### Scenario: Group without a connection
- **WHEN** GitLab does not answer
- **THEN** the page still shows the changed lines and all names

### Requirement: Files that stay in sight
A file with its own reason or a high risk SHALL not be in a group. A file with an open thread, a pending comment or text that is not sent SHALL have its own row below its group.

#### Scenario: Thread in a group
- **WHEN** a file of a group has an open thread
- **THEN** its row stands below the group and shows the thread

#### Scenario: Own reason
- **WHEN** the author gave one of the files its own reason
- **THEN** that file has its own row and its own mark, and the page of the group names it

### Requirement: Marks of a group
Viewing a group SHALL mark each of its files. Each file SHALL say that it was viewed as the same edit. Undo SHALL work for the group and for one file.

#### Scenario: View the group
- **WHEN** the user presses `v` on a group of 236 files
- **THEN** the count of viewed files goes up by 236 and the next page opens
- **AND** each of those files says "Viewed as the same edit"

#### Scenario: Undo
- **WHEN** the user takes the mark of the group away
- **THEN** the files that were viewed with the group are not viewed
- **AND** a file that the user opened and viewed on its own keeps its mark

#### Scenario: After a push
- **WHEN** a new commit changes the lines of one file of a viewed group
- **THEN** only that file says "Changed since you viewed it"

### Requirement: Groups in the rest of the review
All counts SHALL stay counts of files. Next SHALL stop once at a group. Search, filters, the file tree, "Since your review" and coming back after a restart SHALL work with groups.

#### Scenario: Filter a group
- **WHEN** a filter fits only some files of a group
- **THEN** those files are shown one by one

#### Scenario: Group after a restart
- **WHEN** the user closes cairn on the page of a group and opens the merge request again
- **THEN** the page of the group is open, with the same marks

#### Scenario: Group since your review
- **WHEN** the user chooses "Since your review"
- **THEN** every file is on its own
