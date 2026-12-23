# Spec Delta

## Purpose

Gets a new user to their first merge request quickly.

## ADDED Requirements

### Requirement: Short first setup
The system SHALL offer four steps at the first start: connect, projects, theme and the skill for an agent. Every step except connecting can be skipped.

#### Scenario: Already signed in
- **WHEN** cairn already has a login on gitlab.com that works
- **THEN** the first step is done and the setup starts at the projects

#### Scenario: Not signed in
- **WHEN** cairn has no login
- **THEN** the user signs in to gitlab.com with the browser, as on the start screen, and no other program is needed

#### Scenario: Skip all
- **WHEN** the user skips the setup
- **THEN** the start screen with the field for a link opens, and everything can be set later on the settings page

#### Scenario: User of an earlier version
- **WHEN** the user already opened merge requests in cairn
- **THEN** the setup is not shown, and the overview offers to choose projects

#### Scenario: Stop halfway
- **WHEN** the user closes cairn during the setup
- **THEN** the next start continues at the same step, with the earlier choices kept
