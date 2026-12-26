# Spec Delta

## ADDED Requirements

### Requirement: Checks that GitLab did not answer
The Checks card and the Merge dialog SHALL call something passed or not needed only when GitLab said so.

#### Scenario: What GitLab did not say
- **WHEN** GitLab gave no answer about the approvals, or is still checking for conflicts
- **THEN** the line in the Checks card says "Approvals not known" or "Conflicts not known", muted, with the reason
- **AND** a conflict that GitLab already named stays on the card
