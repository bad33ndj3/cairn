# Spec Delta

## Purpose

Tells a new user what cairn does with their login, and gets them signed in, in one step.

## ADDED Requirements

### Requirement: Connect to GitLab
The system SHALL show a card "Connect to GitLab" on the start screen while nobody is signed in. It SHALL say that cairn shows merge requests and sends comments as the user, that it signs in with its own login in the browser, and SHALL offer "Sign in with GitLab".

#### Scenario: First start
- **WHEN** the user starts cairn for the first time
- **THEN** the card "Connect to GitLab" shows with "Sign in with GitLab"
- **AND** the field for a link and Recently opened stay below it, as before

#### Scenario: Signed in
- **WHEN** the user signs in from the card
- **THEN** the card goes away and the list of merge requests shows, as before

#### Scenario: Login ended
- **WHEN** the login ended while the user opened a merge request
- **THEN** the banner of that problem asks to sign in, and the card does not offer a second sign-in button

#### Scenario: Signed out
- **WHEN** the user signs out
- **THEN** the card shows again, with the words that say the user is signed out
