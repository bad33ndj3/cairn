# Spec Delta

## ADDED Requirements

### Requirement: The next step after a decision
The system SHALL offer the way back to the list where it offered to finish the review, when every file is viewed, the user decided, and nothing came after that decision.

#### Scenario: Back to the list after a decision
- **WHEN** every file is viewed and the user approves, requests changes or sends a comment review
- **THEN** the card with the reading order says the decision, in the words of the header
- **AND** its button is "Back to merge requests" instead of "Finish review"

#### Scenario: Back to the list beside Merge
- **WHEN** the user approved and the merge request can be merged
- **THEN** Merge is the only filled button, and "Back to merge requests" is a plain one

#### Scenario: Something new after the decision
- **WHEN** new commits come after the decision, or the user has a pending comment
- **THEN** the button is "Finish review" again

#### Scenario: The reviewed version is gone
- **WHEN** every file is viewed, and GitLab does not have the version of the decision anymore
- **THEN** cairn says that it cannot tell what is new, and the button stays "Finish review"
