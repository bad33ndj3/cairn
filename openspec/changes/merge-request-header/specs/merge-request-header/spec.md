# Spec Delta

## Purpose

The top of a merge request. It answers what the merge request is, where it goes, and whose turn it is, before the user reads anything else.

## ADDED Requirements

### Requirement: Title and number
The system SHALL show the title of the merge request with its number. A long title SHALL wrap to two lines at most, with the full title in the tooltip. Finish review SHALL sit at the top right, with the number of pending comments.

#### Scenario: Long title
- **WHEN** the title has 400 characters
- **THEN** it takes two lines at most and the full title is in its tooltip
- **AND** Finish review stays at the top right, next to the title

#### Scenario: Pending comments on the button
- **WHEN** the user has 2 pending comments
- **THEN** the button says "Finish review · 2 pending"

### Requirement: Wants to merge
The system SHALL show the state in words (Open, Draft, Merged, Closed), the author, the source and target branch and when it was opened, on one line. A button SHALL copy the full name of the source branch.

#### Scenario: Long branch name
- **WHEN** the source branch has a name of 90 characters
- **THEN** the name is cut in the middle, so its start and end both show
- **AND** its tooltip has the full name, and the copy button copies the full name

#### Scenario: Copy the branch
- **WHEN** the user presses the copy button
- **THEN** the full source branch name is on the clipboard and cairn says it is copied
- **AND** nothing is written to GitLab

### Requirement: Whose turn
The system SHALL show one sentence that says whose turn it is, in this order: merged or closed, the user's own merge request, new commits while the user reads, the user approved, a draft of someone else, new commits since the user's review, answers in the user's threads, the user decided and waits for the author, and else the user's turn with the files left and pending comments.

#### Scenario: Your turn
- **WHEN** the user did not review yet and 3 of 3 files are not viewed
- **THEN** the sentence says "Your turn: 3 files left"
- **AND** with 2 pending comments it says "Your turn: 3 files left, 2 pending comments"

#### Scenario: Waiting for the author
- **WHEN** the user requested changes and nothing is new since
- **THEN** the sentence says "You requested changes. Waiting for" and the author's name

#### Scenario: You approved
- **WHEN** the user approves
- **THEN** the sentence says "You approved this" in the colour of success, and Take back approval is next to it

#### Scenario: Your own merge request
- **WHEN** the user is the author and nobody wrote in an open thread since
- **THEN** the sentence says "Your merge request. Waiting for the reviewers."
- **AND** when someone else wrote last in 2 open threads, it says "Your turn: answer 2 threads"

#### Scenario: New commits since your review
- **WHEN** the user reviewed before and the author pushed 1 commit since
- **THEN** the sentence says "Your turn: 1 new commit since your review"

#### Scenario: New commits while you read
- **WHEN** a newer version arrives while the user reads
- **THEN** the sentence says "Your turn: new commits came while you read" until the user takes the newer version
- **AND** viewed marks stay for files that did not change

#### Scenario: Merged
- **WHEN** the merge request is merged
- **THEN** the state says "Merged" and the sentence says "Merged. You can still read and comment."
- **AND** the user can still write a comment, and no Merge button shows

#### Scenario: Closed
- **WHEN** the merge request is closed without merging
- **THEN** the sentence says "Closed without merging. You can still read and comment."

### Requirement: Tabs with counts
The system SHALL show a tab for each part of the merge request that cairn has a screen for, with its count: Conversation with the open threads and Files with the changed files. A tab for a part without a screen SHALL NOT show.

#### Scenario: Counts
- **WHEN** a merge request has 3 changed files and 1 open thread
- **THEN** the tabs say "Conversation 1 open" and "Files 3"
- **AND** no Commits or Pipelines tab shows

#### Scenario: Changed lines
- **WHEN** GitLab gave the diff of every file
- **THEN** the added and removed lines show right of the tabs, such as "+12 −3"
- **AND** when a diff is missing or too large, no line counts show, because they would be wrong
