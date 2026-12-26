# Spec Delta

## Purpose

Lets a user switch between GitLab and GitHub without learning a second set of words, and still recognise each website. It says which words differ and which never do.

## ADDED Requirements

### Requirement: Three words that differ
The system SHALL use the word of the website for exactly three things: the name of the service ("GitLab", "GitHub"), what is reviewed ("merge request", "pull request") and the sign before its number ("!", "#"). Every other word SHALL be the same for both services, also when the website uses another one. That includes "project", "target branch", "pipeline", "thread" and "Finish review".

#### Scenario: A pull request
- **WHEN** the user opens number 12 of `parcels/api` on GitHub
- **THEN** the screens say "pull request", "#12" and "GitHub", in sentences, tooltips, messages and the names that a screen reader reads
- **AND** no text of cairn on these screens says "merge request", "!12" or "GitLab"

#### Scenario: A merge request
- **WHEN** the user opens number 12 of `parcels/api` on GitLab
- **THEN** every text is what it was before GitHub was there

#### Scenario: The start screen
- **WHEN** the list is of a GitHub account
- **THEN** its heading says "Pull requests", and the buttons, sections and filters are at the same place with the same names as for GitLab

#### Scenario: Tab with the pipelines
- **WHEN** the user opens a pull request
- **THEN** the tab says "Pipelines", at the same place as for GitLab
- **AND** the card "Checks" still means "can this be merged?", as for GitLab

### Requirement: Places that belong to no service
A place where the service is not known yet SHALL NOT name one, and SHALL NOT name both.

#### Scenario: Search field
- **WHEN** the user looks at the search field
- **THEN** it says "Search, or paste a link", with any account on the screen

#### Scenario: Link of something else
- **WHEN** the user pastes a link that is not of a merge request or a pull request
- **THEN** the system says that cairn does not know this link, and gives one example for each service

### Requirement: Say what a service cannot do
When a service cannot do something that cairn has for the other one, the system SHALL say so before the user starts, at the place where the action would be. It SHALL NOT show a button that always fails.

#### Scenario: Approval that stays
- **WHEN** the user has approved a pull request
- **THEN** the place of "Take back approval" says "GitHub keeps an approval. You can still request changes."

#### Scenario: Merging
- **WHEN** a pull request can be merged and the user may do that
- **THEN** the place of "Merge" has "Merge on GitHub", which opens the pull request on github.com
