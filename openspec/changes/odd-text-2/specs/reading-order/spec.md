# Spec Delta

## ADDED Requirements

### Requirement: Every line of the reading order
The system SHALL show the words of every line of the reading order: in the file list, or below the skipped steps. Only the lines that fold the block and its name "Reading order" say nothing. The page shows the first 20 skipped steps and counts the rest. Text of the description that is in no reading order that cairn uses SHALL stay in the description.

#### Scenario: Line that is not used
- **WHEN** a reading order has a heading without files, or another line that is not a step
- **THEN** the line counts as a skipped step, and its words stand in the list of skipped steps
- **AND** the words of a step with a file that is not changed stand there too, with the other lines below its heading

#### Scenario: Second or newer block
- **WHEN** a description has a second reading order, or one that is made for another version of cairn
- **THEN** its words stay in the description
