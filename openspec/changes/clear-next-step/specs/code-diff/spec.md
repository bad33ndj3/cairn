# Spec Delta

## ADDED Requirements

### Requirement: The next change is the new text
The system SHALL go to the new line of a change when the old and the new text stand side by side, so that a comment from there is on the new text.

#### Scenario: Next change side by side
- **WHEN** the old and the new text stand side by side, and the user presses `n` and then `c` at a line that was replaced
- **THEN** the comment is on the new line

#### Scenario: Next change that only removes a line
- **WHEN** the next change only removes a line
- **THEN** `n` goes to the old line, because there is no new one
