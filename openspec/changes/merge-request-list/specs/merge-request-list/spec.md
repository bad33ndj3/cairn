# Spec Delta

## Purpose

The list of merge requests on the start screen. It answers which merge request needs the user, and what to do next, also with 50 open merge requests in many projects.

## ADDED Requirements

### Requirement: Rows on one line
The system SHALL show each merge request as one row of 40 px with its title, project and number, author, next step in bold, viewed files, risk, one status and the time of the last change. A long title SHALL be cut so the next step stays on the row, with the full title in the tooltip.

#### Scenario: Fifty rows
- **WHEN** the list holds 50 merge requests in 14 projects
- **THEN** each row is 40 px high
- **AND** while the user scrolls, the head of the group of the rows on top stays at the top of the list

#### Scenario: Long title
- **WHEN** a merge request has a title of 120 characters
- **THEN** the title is cut and the next step is shown in full on the same row

#### Scenario: Same width for a short and a long list
- **WHEN** the window is 1800 px wide
- **THEN** the list is 1200 px wide with 5 merge requests and with 51

#### Scenario: Narrow window
- **WHEN** the window is 700 px wide and a title has 120 characters
- **THEN** the title keeps at least 100 px, the number of the merge request stays whole and the name of the author is cut first
- **AND** the tooltip of the number has the number and the author, and next step and status stay on the row

#### Scenario: Heading
- **WHEN** the list holds merge requests
- **THEN** a heading says how many need the user, such as "46 merge requests need you", counting "Waiting for your review" and "Your merge requests" without drafts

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
- **AND** To review shows "Waiting for your review" and "Waiting for the author"

### Requirement: Project picker
The system SHALL offer a project picker only when the list holds more than one project. It SHALL find a project by part of its name and show per project how many merge requests need the user.

#### Scenario: One project
- **WHEN** all merge requests in the list are in one project
- **THEN** there is no project picker

#### Scenario: Many projects
- **WHEN** the user types part of a project name in the picker and chooses it
- **THEN** only the merge requests of that project show, and the picker names it

### Requirement: Groups that fold
The system SHALL show the groups "Waiting for your review", "Your merge requests" and "Waiting for the author", each with its count, and drafts in one group at the bottom that starts folded. A group head SHALL fold and unfold its group.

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
