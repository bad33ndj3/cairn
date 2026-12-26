# Spec Delta

## Purpose

Shows which pull requests on GitHub need this account now, in the same list and with the same meaning as for GitLab.

## ADDED Requirements

### Requirement: Pull requests that need this account
The list of a GitHub account SHALL have every open pull request where a review is asked of the user, also through a team, where the user reviewed before, or that the user made. It SHALL leave out archived repositories. The sections, the status of a row and the order SHALL mean the same as for GitLab.

#### Scenario: Review asked
- **WHEN** @sam asks @robin for a review of #12
- **THEN** #12 stands under the reviews that wait for @robin

#### Scenario: Asked through a team
- **WHEN** a review of #12 is asked of a team that @robin is in, and not of @robin by name
- **THEN** #12 stands under the reviews that wait, and its tooltip says "Asked of a team that you are in"

#### Scenario: Somebody else of the team reviewed
- **WHEN** GitHub no longer asks the team, because another member reviewed, and @robin did nothing in #12
- **THEN** #12 is gone from the list at the next check

#### Scenario: Reviewed, and waiting for the author
- **WHEN** @robin requested changes in #12 and nobody pushed since
- **THEN** #12 stands with the ones that wait for somebody else

#### Scenario: New commits after the review
- **WHEN** @robin reviewed #12 with cairn, and the author pushed 2 commits
- **THEN** #12 waits for @robin again and says "2 new commits"

#### Scenario: A pull request that the user made
- **WHEN** @robin made #15, and the last pipeline failed
- **THEN** #15 stands under the own ones with the status "Pipeline failed"
- **AND** the same goes for a conflict, a requested change, a missing approval, a draft and "Ready to merge"

#### Scenario: GitHub is still working out the merge state
- **WHEN** GitHub does not know yet whether #15 can be merged
- **THEN** the row says "Checking…", and never "Ready to merge"

### Requirement: Whole list or an honest message
The system SHALL show the list only when GitHub gave all of it, or say what is missing.

#### Scenario: More than one page
- **WHEN** more pull requests need the user than GitHub gives at once
- **THEN** cairn asks for the rest before it says that the list is complete

#### Scenario: GitHub stops halfway
- **WHEN** GitHub does not answer in time, or says that its results are not complete
- **THEN** cairn asks a smaller question once
- **AND** if that does not help, the last stored list stays, with the words that it is stored and how old it is

#### Scenario: Offline
- **WHEN** there is no connection
- **THEN** the stored list of this account shows at once, and the status bar says that the user is offline

#### Scenario: Few questions
- **WHEN** the list is on the screen for an hour with 60 pull requests, and the user does nothing
- **THEN** cairn uses at most a tenth of what GitHub allows this user in an hour
