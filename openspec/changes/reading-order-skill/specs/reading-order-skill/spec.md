# Spec Delta

## Purpose

Makes a coding agent write a reading order that helps a reviewer, in the format that cairn can read.

## ADDED Requirements

### Requirement: Complete and readable block
The skill SHALL make the agent write one block in the `cairn:v1` format, with every changed file once and the commit it was written for.

#### Scenario: Merge request with nine files
- **WHEN** the agent uses the skill on a merge request with nine changed files
- **THEN** the description has one block with nine steps, and cairn skips none of them

#### Scenario: Many files of the same kind
- **WHEN** a merge request has many generated files
- **THEN** each still has a step with level `skip` and a short reason

#### Scenario: Read in GitLab
- **WHEN** someone reads the description in GitLab
- **THEN** the order is shown as a normal numbered list

### Requirement: Order that explains
The skill SHALL make the agent put the files in the order that explains the change best: first what should happen, then the code that does it, then the tests and the rest.

#### Scenario: OpenSpec change
- **WHEN** the merge request has an OpenSpec change and code
- **THEN** the proposal and specs come before the code

### Requirement: Honest reasons
The skill SHALL make the agent give a reason that says what to check in that file, in one or two plain sentences.

#### Scenario: Risk in a few lines
- **WHEN** a risk is in certain lines
- **THEN** the step names those lines and has level `high`

#### Scenario: Not sure
- **WHEN** the agent is not sure about something in a file
- **THEN** the reason says so

#### Scenario: Everything is important
- **WHEN** the agent wants to give every file level `high`
- **THEN** the skill makes it choose, because then the level no longer helps

### Requirement: Keep the rest of the description
The skill SHALL make the agent change only its own block.

#### Scenario: Existing description
- **WHEN** the description already has text
- **THEN** that text stays exactly the same and the block is added at the end

#### Scenario: Update after a new commit
- **WHEN** the description already has a block and there is a new commit
- **THEN** the agent replaces that block and writes the new commit in it

#### Scenario: Description changed in the meantime
- **WHEN** the description changed after the agent read it
- **THEN** the agent reads it again before it saves
