# Spec Delta

## Purpose

The list of merge requests on the start screen. It answers which merge request needs the user, and what to do next, also with 50 open merge requests in many projects.

## ADDED Requirements

### Requirement: Rows on two lines
The system SHALL show each merge request as one row of 48 px. The first line SHALL have only the title. The second line SHALL have the project and number, the author, the risk, the viewed files and the next step in bold. The face of the author, one status and the age SHALL stand in columns. A long title SHALL be cut, with the full title in the tooltip.

#### Scenario: What every row has is quiet
- **WHEN** the next step is "Start reading", "Open" or "Merge"
- **THEN** a screen reader says it and the tooltip of the row has it, and it is not on the screen
- **AND** the start of a title such as `feat(billing):` has a quieter colour than the rest

#### Scenario: Fifty rows
- **WHEN** the list holds 50 merge requests in 14 projects
- **THEN** each row is 48 px high
- **AND** while the user scrolls, the head of the group of the rows on top stays at the top of the list

#### Scenario: Long title
- **WHEN** a merge request has a title of 120 characters
- **THEN** the title is cut, and the status and the age are shown in full on the same row
- **AND** the project, number and author stand on the line below the title

#### Scenario: Same width for a short and a long list
- **WHEN** the window is 1800 px wide
- **THEN** the list is 1200 px wide with 5 merge requests and with 51

#### Scenario: Narrow window
- **WHEN** the window is 700 px wide and a title has 120 characters
- **THEN** the title keeps at least 300 px, the number of the merge request stays whole and the name of the author is cut first
- **AND** the tooltip of the number has the number and the author, and status and age stay on the row

#### Scenario: Heading
- **WHEN** the list holds merge requests
- **THEN** a heading says how many need the user, such as "41 merge requests need you", counting every group without "Waiting for others" and the drafts

### Requirement: One status per row
The system SHALL show one status per merge request with an icon and a word, chosen in this order: Ready to merge, Pipeline failed, Conflict, Waiting for approval, Open threads, Pipeline running, Draft.

#### Scenario: Several things at once
- **WHEN** a merge request has a failed pipeline and a conflict and waits for approval
- **THEN** its status is "Pipeline failed"

#### Scenario: Nothing to say
- **WHEN** GitLab is still checking a merge request, or does not answer for it
- **THEN** the row shows no status, and never "Ready to merge"

#### Scenario: Status comes after the list
- **WHEN** the list arrives
- **THEN** the rows show at once, and their status follows when GitLab has answered for each merge request
- **AND** nothing is written to GitLab

#### Scenario: Overlapping refreshes

- **WHEN** an earlier refresh finishes after a later one
- **THEN** only the latest request can update the list, its statuses or its error

#### Scenario: Loud only when it says something
- **WHEN** a merge request is ready, has a failed pipeline, a conflict or open threads
- **THEN** its status stands on a tint of its own colour, always with its icon and its words
- **AND** "Waiting for approval" and "Pipeline running" stay quiet

#### Scenario: Status arrives while the list is in use
- **WHEN** a new status or a new list arrives while the pointer is on a row or a row has the focus
- **THEN** the words change, and no row moves, disappears or loses the focus until the user lets go of the list
- **AND** this is also so for a row that does not fit the chosen filter anymore

### Requirement: Faces in the list
The system SHALL show the picture of the author on each row, or the letter while there is none, as "Pictures of people" says. The addresses SHALL come with the lists that cairn asks for anyway, and no row SHALL wait for a picture.

#### Scenario: Faces
- **WHEN** the list arrives
- **THEN** the letters show at once, and the pictures take their place without moving anything
- **AND** cairn asks the API of GitLab nothing more for them

### Requirement: Mark of a reading order
The system SHALL show a quiet icon after the author when the description holds a reading order that cairn can read, with "With a reading order" as its tooltip and for a screen reader. It SHALL come from the same reading of the description as the risk, and SHALL be stored with the row.

#### Scenario: With a reading order
- **WHEN** the description has a reading order of the skill
- **THEN** the row has the mark, also when the order has no step with level high
- **AND** it is there after a restart before GitLab answers

#### Scenario: Without a reading order
- **WHEN** the description has no reading order, or one that cairn cannot read
- **THEN** the row has no mark, no risk and no empty place

#### Scenario: Order for an older commit
- **WHEN** the reading order was written for another commit than the latest of the merge request
- **THEN** only the tooltip says so: "With a reading order, written for an older commit"
- **AND** cairn asks GitLab nothing for it

### Requirement: Scope and status filters
The system SHALL offer a scope switch (All, To review, Mine) and four status filters with counts in a fixed order: Ready to merge, Blocked, Waiting for approval, Open threads. Blocked SHALL count a failed pipeline and a conflict.

#### Scenario: Counts per filter
- **WHEN** the user looks at the filters
- **THEN** each shows how many merge requests it would show in the current scope and project, and a filter with zero stays visible

#### Scenario: Choose a filter
- **WHEN** the user chooses Blocked
- **THEN** only merge requests with "Pipeline failed" or "Conflict" show, and choosing it again shows all

#### Scenario: Choose a scope
- **WHEN** the user chooses Mine
- **THEN** only the user's own merge requests show, and the counts follow
- **AND** To review shows every merge request where the user is a reviewer, also when the author has to act

### Requirement: Project picker
The system SHALL offer a project picker only when the list holds more than one project. It SHALL find a project by part of its name and show per project how many merge requests need the user.

#### Scenario: One project
- **WHEN** all merge requests in the list are in one project
- **THEN** there is no project picker

#### Scenario: Many projects
- **WHEN** the user types part of a project name in the picker and chooses it
- **THEN** only the merge requests of that project show, and the picker names it

### Requirement: Groups by status and by turn
The system SHALL show the merge requests in groups that follow what the user can do now, in this order: "Ready to merge", "Yours to fix", "Waiting for your review", "Waiting for others", "Updates from bots" and the drafts. A merge request is in one group only.

#### Scenario: Every group
- **WHEN** the list holds merge requests of every kind
- **THEN** "Ready to merge" has everything with that status, of anyone
- **AND** "Yours to fix" has the user's own with a failed pipeline, a conflict, open threads, or a reason of GitLab that cairn has no word for
- **AND** "Waiting for others" has what the user reviewed and the author has to change, and the user's own that waits
- **AND** "Waiting for your review" has every other review, whatever its status is, without the ones that a bot wrote

#### Scenario: Something is wrong with a merge request of somebody else
- **WHEN** a merge request waits for the review of the user and has a failed pipeline or a conflict
- **THEN** it stays in "Waiting for your review" and counts as needing the user, and its status says what is wrong
- **AND** it stands after the reviews that are fine

#### Scenario: What to open first
- **WHEN** more than one merge request waits for the review of the user
- **THEN** the reviews with new commits come first, then the ones that the user began, with the fewest files left on top
- **AND** in the rest of a group, what changed longest ago comes first

#### Scenario: Read ahead
- **WHEN** cairn reads the first merge requests ahead
- **THEN** they are the first one that waits for a review, and then the ones that stand on top of the list

#### Scenario: Updates from bots
- **WHEN** a bot wrote merge requests that wait for the review of the user
- **THEN** they are one closed line at the bottom that says how many there are and which statuses they have, such as "1 pipeline failed"
- **AND** a search or a status filter opens it, and the fold of the user comes back after that

### Requirement: Groups that fold
The system SHALL show each group with its count. "Updates from bots" and the drafts SHALL start folded. A group head SHALL fold and unfold its group, and a folded group SHALL say which statuses are in it. A new list or status SHALL NOT change a fold.

#### Scenario: Fold a group
- **WHEN** the user clicks the head of a group
- **THEN** its rows hide, and the head stays with its count

### Requirement: Keyboard
The system SHALL let the user move through the list with up and down and open a merge request with Enter.

#### Scenario: Keyboard
- **WHEN** the user presses down in the field above the list
- **THEN** the first merge request has the focus
- **AND** up and down move to the previous and next row, also over the group heads
- **AND** Enter opens the merge request with the focus

### Requirement: Come back to the same place
The system SHALL keep the scope, the filter, the project, the folds and the scroll position while a merge request is open.

#### Scenario: Come back
- **WHEN** the user folds a group, scrolls, opens a merge request and goes back to the list
- **THEN** the list is at the same scroll position, and the group is still folded

### Requirement: GitLab does not answer
The system SHALL keep the last list when a check fails because GitLab does not answer or asks cairn to wait, and SHALL say so in a line above the list with the age of the list. It SHALL try again by itself after a wait that grows with each failure, and never sooner than GitLab asks.

#### Scenario: GitLab does not answer
- **WHEN** GitLab cannot be reached during a check of the list
- **THEN** a line above the list says "GitLab does not answer. The list is from 12 s ago. cairn tries again by itself."
- **AND** the rows stay
- **AND** after the next check that reaches GitLab, the line is gone

#### Scenario: A status request fails for the whole list

- **WHEN** GitLab ends the login or keeps limiting requests while cairn reads row statuses
- **THEN** cairn asks the user to sign in or reports the limit and tries later

#### Scenario: Too many requests
- **WHEN** GitLab answers a check of the list with "too many requests"
- **THEN** the line says "GitLab asks cairn to wait." with the age of the list, and the next try waits at least as long as GitLab asked
