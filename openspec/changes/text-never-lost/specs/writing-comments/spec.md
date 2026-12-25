# Spec Delta

## ADDED Requirements

### Requirement: Only what arrived is done
The system SHALL remove a text from the user's own computer only when that same text arrived at the place it was sent to.

#### Scenario: The same words in two threads
- **WHEN** GitLab did not answer when the user sent an answer, and the user then sends the same words in another thread
- **THEN** the first answer is still there, and can be sent again

#### Scenario: The same words on two lines
- **WHEN** GitLab did not answer when the user sent a comment on a line, and the user then sends the same words on another line
- **THEN** the first comment is still there, and can be sent again

#### Scenario: Typing while a comment is on its way
- **WHEN** the user types on in the field while GitLab did not answer yet, such as after reading another page
- **THEN** the words that were sent arrive once
- **AND** the field keeps all its words as a text that is not sent
