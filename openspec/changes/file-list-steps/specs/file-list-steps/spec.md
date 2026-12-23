## ADDED Requirements

### Requirement: Named steps
A v2 reading order SHALL accept headings with a shared reason. The reviewer SHALL see individually explained files first within each step. A stored review SHALL show the same steps while offline.

#### Scenario: Eighty-seven files
- **WHEN** a reviewer opens a file from a named step in an 87-file review
- **THEN** the current step is open with its reason and progress, and other steps can be expanded
- **AND** Show more reveals the remaining files in a long step

#### Scenario: A step names a file that is not changed
- **WHEN** a named step contains a path outside the change
- **THEN** the list names the skipped step and the missing path above the files and keeps all changed files accessible

#### Scenario: A file is in no step
- **WHEN** the author leaves a changed file out
- **THEN** it comes last under “Not in the reading order”

#### Scenario: Flat order
- **WHEN** a description has a v1 block
- **THEN** the files still form a flat trail in that order

### Requirement: Find a file in a large review
Above 20 files the reading list SHALL offer a path filter and filters for unviewed files, comments and high risk. The filters SHALL include folded and hidden rows.

#### Scenario: Filter across steps
- **WHEN** a reviewer filters by path or status
- **THEN** matching files appear even in folded steps and clearing the filters restores the list

#### Scenario: Group by folder
- **WHEN** more than 20 changed files have no author order
- **THEN** they appear under their folders
