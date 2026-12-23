# Spec Delta

## Purpose

Lets the user read on without waiting for GitLab, and says honestly what GitLab did not confirm yet.

## ADDED Requirements

### Requirement: The last list at once
The system SHALL show the last list of merge requests with its statuses before GitLab answers, also after a restart, and SHALL say that it is stored until GitLab confirms it.

#### Scenario: List after a restart
- **WHEN** the user starts cairn and was signed in before
- **THEN** the last list with its statuses is on the screen before GitLab answers
- **AND** cairn says that it is stored

#### Scenario: Very first list
- **WHEN** no list is stored
- **THEN** the rows show as soon as GitLab gave them
- **AND** a part that is not known yet says so, and is not guessed

#### Scenario: Pointing at the list
- **WHEN** new answers come while the user points at the list
- **THEN** the words change and the rows stay in their place

#### Scenario: Sign out
- **WHEN** the user signs out
- **THEN** the stored list and everything that was read ahead is gone from this computer

### Requirement: A stored merge request at once
The system SHALL show a merge request that it stored before GitLab answers, and SHALL say that it is stored until GitLab confirms it.

#### Scenario: Slow GitLab
- **WHEN** the user opens a stored merge request and GitLab is slow
- **THEN** the stored text can be read, and cairn says that it is stored
- **AND** what is new comes in after it

#### Scenario: Open without internet
- **WHEN** the user opens a stored merge request without a connection
- **THEN** the stored text stays, and cairn says why it is not checked

#### Scenario: Push since
- **WHEN** GitLab has a newer version and the user already reads
- **THEN** the text on the screen does not change by itself
- **AND** cairn offers the newer version

#### Scenario: Access is gone
- **WHEN** GitLab no longer gives the merge request to the user
- **THEN** the stored text leaves the screen

### Requirement: Reading ahead
The system SHALL read what the user probably opens next, SHALL only read, and SHALL never let a click wait for it.

#### Scenario: Next file
- **WHEN** the user goes to the next file in the reading order and GitLab had the time to answer
- **THEN** that file shows without waiting for GitLab

#### Scenario: Click while reading ahead
- **WHEN** the user opens something while cairn reads ahead
- **THEN** what the user opens goes first

#### Scenario: Quickly through files
- **WHEN** the user chooses file after file, faster than GitLab answers
- **THEN** the last chosen file is on the screen, and never the text of another one

#### Scenario: File comes in during a click
- **WHEN** the text of a file comes in while the mouse button is down on "Viewed, next"
- **THEN** the click counts, once

#### Scenario: Text before the part for code
- **WHEN** the user opens a page of text while the part for code still loads
- **THEN** the text is on the screen without waiting for it

#### Scenario: Only in memory
- **WHEN** a file was read ahead and never opened
- **THEN** it is not on the disk

### Requirement: Never more than GitLab allows
The system SHALL send at most 6 requests at once, SHALL follow the limits that GitLab sends, and SHALL say so when it must wait.

#### Scenario: Too many requests while reading ahead
- **WHEN** GitLab answers with "too many requests"
- **THEN** cairn stops reading ahead, and nothing goes out before the time that GitLab gives

#### Scenario: Question too heavy
- **WHEN** GitLab refuses the question for the list, or gives only a part of the answer
- **THEN** cairn asks smaller, and then one by one
- **AND** it never shows a part as the whole list

#### Scenario: Files of a text search
- **WHEN** a text search needs the text of many changed files
- **THEN** cairn asks GitLab for up to 100 files with one question
- **AND** a file that is not in the answer, or whose text is not the file byte for byte, is asked alone

#### Scenario: Question for files refused
- **WHEN** GitLab does not answer the question for many files
- **THEN** cairn asks file by file, and does not ask that question again

### Requirement: Long pages stay complete
The system SHALL let the user reach every comment on a page of hundreds of threads, also one that is not drawn yet.

#### Scenario: Find a comment that is not drawn
- **WHEN** the user searches with Cmd+F for words in a comment far down
- **THEN** cairn counts it, goes to it and highlights the words

#### Scenario: Link to a comment far down
- **WHEN** the user opens a link to that comment
- **THEN** it is on the screen

#### Scenario: Keyboard through all threads
- **WHEN** the user goes on with Tab
- **THEN** every thread gets its turn, and an answer field keeps the focus

#### Scenario: Back at the same place
- **WHEN** the user goes to a file and back
- **THEN** the thread stands at the same height

### Requirement: Colors on the screen first
The system SHALL color the lines on the screen before the rest of a very large diff.

#### Scenario: Very large diff
- **WHEN** the user opens a diff of 50,000 lines
- **THEN** the lines on the screen have their colors without waiting for the rest of the file
