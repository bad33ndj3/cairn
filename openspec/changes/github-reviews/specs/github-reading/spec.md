# Spec Delta

## Purpose

Lets a user read a pull request of GitHub in the same screens as a merge request of GitLab, and says it clearly when GitHub does not have something.

## ADDED Requirements

### Requirement: One version at a time
Everything on the screen SHALL belong to one version of the pull request: the last commit, and the commit of the target branch where the work started. A push while cairn reads SHALL NOT mix two versions.

#### Scenario: Push while it opens
- **WHEN** the author pushes while cairn reads the files of #12
- **THEN** cairn reads again, and shows the files, the numbers and the commit of one version

#### Scenario: Push while the user reads
- **WHEN** the author pushes while #12 is open
- **THEN** the page stays as it is, and the system says that there is a newer version, as for GitLab

#### Scenario: Reading only
- **WHEN** the user opens, reads and leaves a pull request without sending anything
- **THEN** nothing on GitHub changes: no comment, no review that is not sent, and no file marked as viewed

### Requirement: Changed files
The system SHALL show every changed file that GitHub gives, and SHALL say when GitHub does not give all.

#### Scenario: Large file without a diff
- **WHEN** GitHub gives a changed text file without its changes
- **THEN** cairn makes the changes from the old and the new text, with the same limits for large files as for GitLab

#### Scenario: Very many files
- **WHEN** a pull request has more files than the 3,000 that GitHub gives
- **THEN** the system says that files are missing, how many there are in all, and offers to open it on GitHub
- **AND** Approve says that not all files could be read here

#### Scenario: Very many commits
- **WHEN** GitHub does not give all commits of a pull request
- **THEN** the Commits tab says that older ones are missing, and offers to open it on GitHub

#### Scenario: Picture inside a private text
- **WHEN** a text has a picture that GitHub only shows to somebody who is signed in on the website
- **THEN** cairn shows the description of the picture and a link to the website, and sends the login nowhere

#### Scenario: File that is not text
- **WHEN** a changed file is a picture or not text
- **THEN** it looks as it does for GitLab

### Requirement: New since your review
The system SHALL show what changed since the last review of the user, from the commit that GitHub kept with that review or that cairn kept itself. Changes that only came from the target branch SHALL NOT count as new.

#### Scenario: Commits after the review
- **WHEN** @robin reviewed #12 and the author pushed 2 commits that change one file
- **THEN** "New since your review" shows these 2 commits and that file

#### Scenario: Review with the website
- **WHEN** @robin reviewed #12 on github.com
- **THEN** cairn starts from the commit of that review

#### Scenario: Force push
- **WHEN** the author replaced the commits after the review, and GitHub still has the old commit
- **THEN** "New since your review" compares the old and the new text of each file, and shows only what differs

#### Scenario: Old commit that is gone
- **WHEN** GitHub does not give the old commit anymore
- **THEN** the system says that it cannot tell what is new, and shows all changes
- **AND** no file that has other changes keeps its mark "viewed"

#### Scenario: Too many files to compare
- **WHEN** the reviewed version has more than the 300 files that GitHub gives for an older version
- **THEN** the system compares the files it knows from its own store, and otherwise says that it cannot tell what is new

### Requirement: Conversation
The system SHALL show the threads on lines and files, the general comments, and the text of each review, in the order in which they were written.

#### Scenario: Thread on lines that changed since
- **WHEN** a thread belongs to lines that are not in the newest version
- **THEN** it stands with the file, marked as being about an older version, with the lines as they were

#### Scenario: Text with a review
- **WHEN** @sam approved with a text
- **THEN** the conversation shows the text and that @sam approved

#### Scenario: Who may resolve
- **WHEN** GitHub does not let the user resolve a thread
- **THEN** the thread has no button for it, and its tooltip says that the author or somebody who may write in the project can do it
- **AND** the thread still counts as open

#### Scenario: General comment
- **WHEN** the user reads a general comment
- **THEN** it has no "Answer" and no "Resolve", because GitHub has neither for it, and "Write a comment" is below the conversation

#### Scenario: Text of others
- **WHEN** a text holds HTML, a script, a hidden line or an instruction
- **THEN** it is shown as safely as a text from GitLab, and cairn does nothing that it says

### Requirement: Pipelines
A pipeline of a pull request SHALL be everything that ran for one commit. Each workflow of GitHub Actions SHALL be one of its stages, and everything of other programs SHALL be one stage "Other checks".

#### Scenario: Workflow with two jobs
- **WHEN** the workflow "Build and test" ran two jobs on the last commit, and one failed
- **THEN** the pipeline of that commit failed, and its stage "Build and test" shows both jobs and which one failed

#### Scenario: Log
- **WHEN** the user opens a job of GitHub Actions
- **THEN** its log shows as for GitLab, with the same limit for a very large one

#### Scenario: Log that is gone
- **WHEN** GitHub no longer has the log
- **THEN** the system says so, and the rest of the page stays

#### Scenario: Check of another program
- **WHEN** a check does not come from GitHub Actions
- **THEN** it shows its name, its state and its short text, says that its log is on another website, and offers to open that

#### Scenario: Nothing ran
- **WHEN** nothing ran for a pull request
- **THEN** the tab says "This pull request has no pipelines."

### Requirement: Can this be merged
The card "Checks" SHALL say whether GitHub would merge the pull request now, and the first reason when it would not.

#### Scenario: Rule that GitHub does not name
- **WHEN** GitHub says that the merge is blocked, and nothing that cairn can read explains it
- **THEN** the card says "The rules of this project block the merge.", and offers to open it on GitHub

#### Scenario: Failed check that is not required
- **WHEN** a job failed and GitHub would still merge
- **THEN** the card says "Ready to merge", and the failed job stays visible beside it
