# Spec Delta

## Purpose

Lets a reviewer who comes back read only what is new, and see what happened to their questions.

## ADDED Requirements

### Requirement: New since your review
The system SHALL say how many commits were added since the last review of the user.

#### Scenario: One new commit
- **WHEN** the author added one commit after the review
- **THEN** the conversation says "1 new commit since your review" and offers to show those changes

#### Scenario: Nothing new
- **WHEN** there is no new commit
- **THEN** no such message is shown

#### Scenario: Never reviewed
- **WHEN** the user did not review this merge request before
- **THEN** only all changes are offered

### Requirement: Two views of the changes
The system SHALL let the user switch between "Since your review" and "All changes".

#### Scenario: Since your review
- **WHEN** the user chooses "Since your review"
- **THEN** only files that changed since then are listed, in the reading order, and the diff shows only the new changes

#### Scenario: Switch while reading
- **WHEN** the user switches while a file is open
- **THEN** the same file stays open at the nearest line or block that is in both views

#### Scenario: File that is not new
- **WHEN** the open file has no changes since the review and the user switches to "Since your review"
- **THEN** the system says that nothing changed in this file and offers the next file that did

#### Scenario: After a rebase
- **WHEN** the author rebased the branch
- **THEN** changes that only come from the target branch are not shown as new

#### Scenario: Only files that are gone
- **WHEN** files left the merge request since the review, no other file changed, and the user chooses "Since your review" on the conversation
- **THEN** the names of those files stand beside the conversation, because the Files tab has no file to open

#### Scenario: Old version is gone
- **WHEN** GitLab no longer has the version the user reviewed
- **THEN** all changes are shown and the system says why

### Requirement: What happened to your question
The system SHALL show a thread together with the lines it was about, the lines as they are now, and all answers.

#### Scenario: Lines changed
- **WHEN** a new commit changed the lines of a thread
- **THEN** the old and the new lines are shown with the thread, with the commit that changed them

#### Scenario: Lines removed
- **WHEN** a new commit removed the lines of a thread
- **THEN** the old lines are shown with the text that they were removed, and a link to the place where they stood

#### Scenario: Lines did not change
- **WHEN** there is an answer but the lines are the same
- **THEN** the system says that the lines did not change and shows the answer

#### Scenario: Many commits since the question
- **WHEN** the lines of a thread changed some commits ago
- **THEN** the system reads at most 20 commits, a few at a time, and names the same commit as when it reads them one by one

#### Scenario: Many threads to look up
- **WHEN** the page has many threads whose lines can have changed
- **THEN** the first threads on the page are complete first, and the last ones later
- **AND** a file or a thread that the user opens goes first, also when little is left of what GitLab allows in a minute
- **AND** a thread that left the screen before its turn is not looked up

#### Scenario: Not resolved automatically
- **WHEN** the lines of a thread changed
- **THEN** the thread stays open until someone resolves it

### Requirement: Go through your threads
The system SHALL let the user go through their own open threads that have a new answer or changed lines.

#### Scenario: Next thread
- **WHEN** the user resolves or answers such a thread
- **THEN** the next one is offered, and the number that is left is shown

#### Scenario: Last thread
- **WHEN** the last one is handled
- **THEN** the system offers the first file that changed and is not viewed
