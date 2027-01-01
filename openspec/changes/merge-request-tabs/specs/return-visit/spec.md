# Spec Delta

## ADDED Requirements

### Requirement: The place in the conversation
The system SHALL open a merge request at the place in the conversation where the user stopped, when the conversation was the last page.

#### Scenario: Back in the conversation
- **WHEN** the user reads a thread far down in the conversation, leaves the merge request and opens it again, also after a restart
- **THEN** that thread stands at the same height

#### Scenario: Something new above it
- **WHEN** a thread came in above the place where the user stopped
- **THEN** the thread of last time still stands at the same height

#### Scenario: No place stored
- **WHEN** an older cairn stored the review, or the thread of last time is gone
- **THEN** the merge request opens, at the top or at the same distance from it
