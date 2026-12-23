# Spec Delta

## Purpose

Merging a merge request from cairn: the Merge and Merge when ready actions in the Checks card, the dialog that asks first, and the guard against commits the user did not read.

## ADDED Requirements

### Requirement: Merge only after the dialog
The system SHALL write a merge to GitLab only after the user confirms it in the Merge dialog. Opening, cancelling or closing the dialog SHALL write nothing. The confirm button SHALL be off while the call runs.

#### Scenario: Merge after the dialog
- **WHEN** the merge request is ready to merge and the user clicks Merge in the Checks card
- **THEN** a dialog asks "Merge !12 into main?" with the title and the checks, "Squash the commits into one" and "Delete the branch retry-parcels", both on, and says it cannot be undone from cairn
- **AND** nothing is written to GitLab until the user clicks "Merge now"
- **AND** after Cancel nothing is written
- **AND** while GitLab answers, "Merge now" is off
- **AND** GitLab gets one merge with the head commit on screen, squash and delete branch as chosen
- **AND** after it, the header says "Merged. You can still read and comment." and there is no Merge

#### Scenario: GitLab refuses the merge
- **WHEN** GitLab refuses the merge, or does not answer and the merge request is still open
- **THEN** the dialog says that it is not merged, with the reason of GitLab, and the user can try again

### Requirement: Never merge an unread commit
Before it merges, the system SHALL ask GitLab for the merge request again, and SHALL NOT merge when its head commit is not the one on screen. It SHALL send the head commit on screen with the merge, so GitLab refuses the merge after a push in between.

#### Scenario: New commits between opening the Merge dialog and confirming
- **WHEN** the user opens the Merge dialog, the author pushes a new commit, and the user clicks "Merge now"
- **THEN** nothing is merged
- **AND** the dialog says "There is a newer commit. Read it first."
- **AND** the newer version waits behind "Show the newer version", and "Merge now" stays off

#### Scenario: A push after cairn asked
- **WHEN** GitLab has a newer head commit than the one cairn sends
- **THEN** GitLab refuses the merge, and the dialog says "There is a newer commit. Read it first."

### Requirement: The action in the Checks card
The Checks card SHALL show "Merge" when it is ready to merge, and "Merge when ready" when only the pipeline is still running. It SHALL show neither when another reason stops the merge, when GitLab says the user may not merge, or when the merge request is merged or closed. When GitLab merges it by itself after the pipeline, the card SHALL say so.

#### Scenario: Merge when ready
- **WHEN** the only reason is the running pipeline and the user clicks "Merge when ready" and confirms in the dialog
- **THEN** GitLab gets the merge with `auto_merge` and the head commit on screen
- **AND** the card says it merges when the pipeline passes, and has no Merge button

#### Scenario: Quiet Merge until every file is viewed
- **WHEN** the merge request can be merged and the user has not viewed every file
- **THEN** "Merge" has only its edge, stands on the same place, and its tooltip says how many files are not viewed yet, such as "2 files not viewed yet"
- **AND** it opens the Merge dialog as always
- **AND** after the last file is viewed "Merge" is the green button and has no tooltip

#### Scenario: Merge request without files
- **WHEN** the merge request can be merged and has no files to view
- **THEN** "Merge" is the green button and says nothing about files

#### Scenario: Not allowed to merge
- **WHEN** GitLab says the user may not merge
- **THEN** the card has no Merge button

#### Scenario: Merged or closed
- **WHEN** the merge request is merged, or closed without merging
- **THEN** the header says so and that the user can still read and comment
- **AND** there is no Merge, no Merge when ready and no Checks card
- **AND** files can be read and a comment can be written

### Requirement: Other actions open GitLab
Rebase, Mark as ready, Back to draft and Edit SHALL NOT write to GitLab. They SHALL open the merge request in the browser.

#### Scenario: Other actions open GitLab
- **WHEN** the user clicks "Rebase in GitLab" on a merge request that is behind, or "Back to draft in GitLab" or "Edit in GitLab" on their own merge request
- **THEN** the browser opens the merge request in GitLab
- **AND** nothing is written to GitLab

### Requirement: Ready to merge in the header
On the user's own open merge request, the header SHALL say "Ready to merge" when the Checks card says it.

#### Scenario: Your own merge request is ready
- **WHEN** the user opens their own merge request and it is ready to merge
- **THEN** the header says "Ready to merge" and the Checks card has Merge

### Requirement: Check the target and outcome
The system SHALL check the target again before sending and SHALL report an uncertain outcome if it cannot confirm the result.

#### Scenario: Target changed
- **WHEN** the target changes from main to release before confirmation
- **THEN** cairn warns about the new target and sends no merge request
