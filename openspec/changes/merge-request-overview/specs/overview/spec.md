# Spec Delta

## Purpose

Answers one question at the start of the day: which merge request needs me now?

## ADDED Requirements

### Requirement: Groups by who has to act
The system SHALL know for each open merge request who has to act: the user as a reviewer, the user as the author, or somebody else. The groups on the screen follow from that and from the status: see "Groups by status and by turn" in `merge-request-list`. A merge request is in one group only.

#### Scenario: Your review is needed
- **WHEN** the user is a reviewer and has not reviewed the latest version
- **THEN** the merge request is in "Waiting for your review", or in "Ready to merge" when nothing blocks it

#### Scenario: Author has to act
- **WHEN** the user reviewed the latest version and has open threads without a new answer, or requested changes
- **THEN** the merge request is in "Waiting for others", or in "Ready to merge" when nothing blocks it

#### Scenario: Nothing left to do for the user
- **WHEN** the user approved and has no open threads
- **THEN** the merge request is not in the list, and it can still be found by searching

#### Scenario: No reviewer yet
- **WHEN** a merge request in a chosen project has no reviewer and is not a draft
- **THEN** it is in "No reviewer yet", and that group starts closed

#### Scenario: Nothing waits
- **WHEN** no merge request needs the user
- **THEN** the system says so, with the time of the last check and the number of projects
- **AND** it says so in a title, "Nothing waits for you", where the title of a full list stands, with one line that says what will come here

#### Scenario: Drafts
- **WHEN** a merge request in the list is a draft
- **THEN** it is not in its group, but in one closed row at the bottom, such as "2 drafts"
- **AND** a search opens that row

#### Scenario: Check again
- **WHEN** the user looks at the list
- **THEN** the system offers Refresh, with the time of the last check in its tooltip, and says how far the list is behind when GitLab has not answered for 10 minutes

### Requirement: Next step in words
The system SHALL say for each merge request what the user can do next.

#### Scenario: Halfway
- **WHEN** the user opened the merge request in cairn before and viewed 1 of 9 files
- **THEN** the next step is "Continue, 8 files left"

#### Scenario: Never opened
- **WHEN** the user never opened the merge request in cairn
- **THEN** the next step is "Start reading"

#### Scenario: New commits
- **WHEN** there are 3 commits since the review of the user
- **THEN** the next step is "Look at 3 new commits"

#### Scenario: Own merge request is ready
- **WHEN** nothing blocks merging of the user's own merge request
- **THEN** the next step is "Merge", and it opens the merge request without merging it
- **AND** it is in "Ready to merge", with that status on a green tint

### Requirement: State at a glance
The system SHALL show for each merge request the number of files with level high, viewed files, open threads, approvals, the state of the pipeline and the time of the last change.

#### Scenario: No reading order
- **WHEN** the description has no reading order
- **THEN** the risk is empty and not shown as "low"

#### Scenario: Not only color
- **WHEN** the state of a pipeline is shown with an icon
- **THEN** its name can also be read, and a screen reader says it

#### Scenario: Part cannot be fetched
- **WHEN** GitLab does not answer for one project
- **THEN** the other projects are shown, and the system names the project that is missing

### Requirement: Search or paste
The system SHALL search in title, number, project and author, and SHALL open a pasted link from the same field.

#### Scenario: Search
- **WHEN** the user types a part of a title
- **THEN** only merge requests that match are shown, also from groups that were closed

#### Scenario: Link
- **WHEN** the user pastes a link to a merge request that is not in the list
- **THEN** the system shows its number and project, and offers to open it

#### Scenario: Link to another server
- **WHEN** the user pastes a link to a merge request on another server than gitlab.com
- **THEN** the system says that cairn works with gitlab.com only for now, as the start screen does

#### Scenario: Nothing found
- **WHEN** nothing matches
- **THEN** the system says so and offers to clear the search

### Requirement: Filter by project
The system SHALL let the user show the merge requests of one project.

#### Scenario: Come back
- **WHEN** the user opens a merge request and goes back to the list
- **THEN** the filter, the search text and the position in the list are the same
