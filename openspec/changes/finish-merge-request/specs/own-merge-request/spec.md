# Spec Delta

## Purpose

Lets an author handle a review and keep the merge request up to date, in the same window in which they read it.

## ADDED Requirements

### Requirement: Edit the description
The system SHALL let the user edit the description when GitLab allows it.

#### Scenario: Reading order block
- **WHEN** the user edits a description with a reading order block
- **THEN** the whole text with the block is shown, and the block is saved exactly as it stands in the text

#### Scenario: Changed by someone else
- **WHEN** the description was changed in GitLab while the user was editing
- **THEN** nothing is overwritten, and both versions are shown so the user can choose

#### Scenario: Stop halfway
- **WHEN** the user leaves the page while editing
- **THEN** the text is still there when the user comes back

### Requirement: Draft and ready
The system SHALL let the user switch the merge request between draft and ready.

#### Scenario: Mark as ready
- **WHEN** the author chooses "Mark as ready"
- **THEN** the merge request is no longer a draft, and the blockers are shown again

### Requirement: Ask for a new review
The system SHALL let the author ask a reviewer to look again.

#### Scenario: Ask again
- **WHEN** the author asks a reviewer to look again
- **THEN** GitLab tells the reviewer, and cairn shows that the review was requested

#### Scenario: Open questions
- **WHEN** that reviewer has open threads without an answer
- **THEN** the number of those threads is shown before the author asks
