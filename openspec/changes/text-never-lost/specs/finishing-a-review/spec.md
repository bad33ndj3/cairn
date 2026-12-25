# Spec Delta

## ADDED Requirements

### Requirement: Summary that arrived after all
The system SHALL take the summary out of the panel as soon as it knows that GitLab has it, and SHALL NOT take words that the user typed after it.

#### Scenario: Summary that arrived after all
- **WHEN** GitLab took the summary but its answer was lost, and cairn finds it at a later look
- **THEN** the field of the summary is empty, and the panel says "Your summary did arrive."
- **AND** the summary is in GitLab once

#### Scenario: Other words after a lost answer
- **WHEN** the user changed the summary before cairn found the earlier one
- **THEN** the changed summary stays in the field, and can be sent

### Requirement: Approve only the changes that were read
The system SHALL treat a merge request with another target branch as a newer version, also when the head commit is the same, and SHALL NOT send an approval that the user gave for the version before it.

#### Scenario: Another target branch just before approving
- **WHEN** the target branch changed, so the changes are others at the same head commit, and the user chooses Approve on the version before
- **THEN** no comment, no summary and no approval is sent, and all of them are kept
- **AND** the system says that there is a newer version and offers to show it

#### Scenario: Approval that GitLab refuses until the next push
- **WHEN** the user read the newest version, and GitLab refuses the approval because an earlier version with the same head commit had other changes
- **THEN** the system says that the user can only approve on the website of GitLab until the next push, and whether the comments are sent
- **AND** a button opens the merge request in GitLab
- **AND** the system does not say that there is a newer version
