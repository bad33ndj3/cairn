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
