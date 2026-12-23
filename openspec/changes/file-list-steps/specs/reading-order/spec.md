## MODIFIED Requirements

### Requirement: Format of the block
The system SHALL read a block that starts with a line `<!-- cairn:v1 head=<commit> -->` and ends with a line `<!-- /cairn -->`. In v1 each step is one numbered line with a level in bold, a path between backticks with optional lines, a colon and a reason. The order of the lines is the reading order, whatever the numbers say. A `cairn:v2` block also accepts `### Name: reason` headings. Under each heading the reason on a file is optional. Files with individual reasons appear first. The lines `<details>`, `<summary>…</summary>` and `</details>` only fold the block on GitLab, and are not steps. The skill writes them.

#### Scenario: Folded block
- **WHEN** the block stands inside `<details>` with a summary
- **THEN** the order, the numbers of the steps and the warnings are the same as without it
- **AND** nothing of it stays in the description that cairn shows

#### Scenario: Several lines or ranges
- **WHEN** a path ends with `:12,32-38`
- **THEN** line 12 and lines 32 to 38 of the new version are pointed out

#### Scenario: Path with spaces or a colon
- **WHEN** the path between the backticks contains spaces, or a colon that is not followed by only numbers, commas and dashes
- **THEN** the whole text between the backticks is the path

#### Scenario: Level in capitals
- **WHEN** a level is written as `High` or `HIGH`
- **THEN** it is read as `high`

#### Scenario: Same file twice
- **WHEN** two steps name the same file
- **THEN** the file is listed once, at the first position, with the highest of the two levels and both reasons at their own lines

#### Scenario: Renamed or deleted file
- **WHEN** a step names the old or the new path of a renamed file, or the path of a deleted file
- **THEN** the step belongs to that file

#### Scenario: Step that cannot be read
- **WHEN** a step has an unknown level, has neither a file nor a step reason or names a file that is not changed
- **THEN** the system skips that step, uses the other steps and shows which step was skipped and why

#### Scenario: Lines that do not exist
- **WHEN** a step names lines that are not in the new version of the file
- **THEN** the reason is shown at the top of the file

#### Scenario: Two blocks
- **WHEN** the description contains more than one block
- **THEN** the first block is used and the system shows a warning

#### Scenario: Empty, unfinished or newer block
- **WHEN** a block has no steps that can be read, has no end line, or has a version other than `v1` or `v2`
- **THEN** the system makes its own order and shows a warning

### Requirement: Check a reading order locally
The optional checker SHALL validate a description against the committed branch using local Git and the same reading-order parser as cairn.

#### Scenario: Local reading order check
- **WHEN** an author supplies a base ref and a description with a v2 block
- **THEN** the checker accepts shared and individual reasons and reports stale commits or invalid line numbers
- **AND** it leaves the description unchanged and contacts no remote service
