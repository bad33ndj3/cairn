# Spec Delta

## ADDED Requirements

### Requirement: A log of any form
The time to read a job log SHALL grow with its length only, whatever its lines hold. A log line of a megabyte SHALL take at most a second.

#### Scenario: Very long line in a log
- **WHEN** a job log has a line of a megabyte with section marks or colour codes that never end
- **THEN** the log shows, with that line as it is
- **AND** the window and the other merge requests keep answering
