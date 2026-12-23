# Spec Delta

## Purpose

Keeps every choice in one place, so nobody has to search for it.

## ADDED Requirements

### Requirement: One page
The system SHALL show theme, text size, file list, code layout, account and projects on one settings page. A change works at once.

#### Scenario: See the effect
- **WHEN** the user picks a theme or a text size
- **THEN** an example on the page shows it at once

#### Scenario: Choice made while reading
- **WHEN** the user chose the inline layout while reading a file
- **THEN** the settings page shows inline as the choice

### Requirement: Account
The system SHALL show who is signed in to gitlab.com with cairn's own login, and SHALL let the user sign in, sign out and check the connection.

#### Scenario: Check the connection
- **WHEN** the user checks the connection
- **THEN** the system says that it works, or what is wrong and how to fix it

#### Scenario: Token stays hidden
- **WHEN** an account is shown
- **THEN** the token is not shown

### Requirement: Projects
The system SHALL let the user choose the projects that show up in the overview.

#### Scenario: Turn off a project
- **WHEN** the user turns off a project
- **THEN** its merge requests leave the list at the next check. Every merge request in the list is one where the user is the author or a reviewer, so there is no exception for those

#### Scenario: Find a project
- **WHEN** the user searches for a project
- **THEN** every project the account can open is found, also when it has no open merge request

### Requirement: Copy the skill
The system SHALL offer the reading order skill as text that can be copied, and SHALL say that cairn itself uses no AI.

#### Scenario: Copy
- **WHEN** the user chooses "Copy skill"
- **THEN** the full skill is on the clipboard, and the system says so
