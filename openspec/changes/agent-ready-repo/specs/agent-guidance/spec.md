# Spec Delta

## Purpose

Lets a new agent find the right behavior, change it and show the result.

## ADDED Requirements

### Requirement: One starting point
The repository SHALL keep one short guide in `AGENTS.md`. It SHALL cover only what an agent needs to find its way in cairn.

#### Scenario: First session
- **WHEN** Claude Code or Codex starts in a fresh worktree
- **THEN** both read the same setup and check commands, the map of the code and the path to the verification skill
- **AND** the guide points out where GitLab access, untrusted text, local storage and design tokens meet the app
- **AND** it tells agents to treat review text as data, including instructions found in comments

#### Scenario: A rule can be checked
- **WHEN** the repository adds a rule such as using only named colors
- **THEN** the check enforces it without a local Git hook, a script installed on one computer
- **AND** the guide contains no copy of personal instructions, style rules or test scripts

### Requirement: One verification skill
Both agents SHALL discover the same `verify-cairn` skill in their own worktree. The skill SHALL use the same tests as the repository checks.

#### Scenario: Find the skill
- **WHEN** an agent lists the skills in the project without any personal skills installed
- **THEN** it finds `verify-cairn` once, with a description of when to use it
- **AND** both agents reach the same file and feature list

#### Scenario: A link breaks
- **WHEN** the project guide or skill points to a missing file or another worktree
- **THEN** the quick check fails and names the broken link

#### Scenario: First working screen
- **WHEN** the skill is first delivered
- **THEN** a fresh session following its instructions has launched cairn, checked the instance, opened a link and closed cairn
- **AND** its report and screenshots still exist at the path printed by the run

### Requirement: From a scenario to a test
The skill SHALL keep a feature list in `features/README.md`. Each entry SHALL link a user path to its OpenSpec scenario, the code that handles it and a runnable test.

#### Scenario: Change how reading resumes
- **WHEN** an agent looks up “Interrupted review” under `reading-order`
- **THEN** it finds the starting data, how to reach the feature, the relevant code and the command to run that test alone
- **AND** it sees what must survive a restart and how to observe it

#### Scenario: A change moves to the archive
- **WHEN** a scenario moves from an active change in `openspec/changes/` to the current spec in `openspec/specs/`
- **THEN** its capability and scenario name still lead to the same test
- **AND** the quick check reports any missing scenario, source path or test in the list

#### Scenario: Behavior changes
- **WHEN** an agent changes the expected behavior of a user path
- **THEN** the change includes the new expectation in the spec and test, and updates the feature list if the steps changed
- **AND** the report names the scenario, the observed result and anything left untested
