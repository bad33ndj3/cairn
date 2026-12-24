# Spec Delta

## Purpose

Gives each worktree the same tools and clear answers when a change breaks something.

## ADDED Requirements

### Requirement: Set up a fresh worktree
The repository SHALL provide one command, `./setup`, to prepare the tools and dependencies at the versions recorded in the repository.

#### Scenario: Clean start
- **WHEN** a developer has only the prerequisites listed in the README and runs `./setup` twice
- **THEN** both runs succeed without prompts, a GitLab login or personal tools
- **AND** neither run changes tracked files, another worktree or the user's settings

#### Scenario: A tool is missing
- **WHEN** setup cannot install a required tool
- **THEN** it stops with an error that names the tool, the required version and how to get it

### Requirement: One complete check
The repository SHALL provide one command, `./check`, for both local use and continuous integration (CI), the automated checks on GitHub.

#### Scenario: Full run
- **WHEN** a developer or CI runs `./check`
- **THEN** it runs the quick checks, builds the desktop app and runs its tests, including the offline review
- **AND** it reports each result and duration, leaves tracked files alone and fails if any required step fails or cannot run

#### Scenario: Clean CI machine
- **WHEN** GitHub starts a job with only the documented prerequisites
- **THEN** it runs `./setup` and the same check or test command a developer runs, without a second list of tests

#### Scenario: Quick feedback
- **WHEN** an agent runs `./check --quick` during an edit
- **THEN** it checks formatting, code rules, project links, design tokens and small tests without opening the app
- **AND** it runs `openspec validate --all --strict` to check active changes and current specs
- **AND** the result says which desktop checks still need to run

#### Scenario: One test fails
- **WHEN** a test fails locally or on GitHub
- **THEN** the output shows the failing step, expected and actual results, and the file and line when available
- **AND** it prints the command to repeat that test alone and where to find the evidence

#### Scenario: Temporary exception
- **WHEN** a developer sets `CAIRN_SKIP_RULE`, a local setting naming one style rule
- **THEN** the result names the skipped rule and labels the run incomplete
- **AND** unknown rules and attempts to skip safety checks fail
- **AND** CI rejects the setting

### Requirement: Take new versions calmly
The repository SHALL get new versions of its packages and of the actions on GitHub as pull requests, at most once a week, and only after a version has been out for some days.

#### Scenario: A new version of a package
- **WHEN** a package or an action has a new version that is at least 7 days old
- **THEN** the next Monday one pull request holds all small updates of the packages, and one holds those of the actions
- **AND** a big version comes alone, after 30 days
- **AND** the same checks as for any pull request decide whether it can merge

#### Scenario: A new Electron
- **WHEN** Electron has a new version
- **THEN** it comes in a pull request of its own, without the week of waiting

#### Scenario: The diff viewer
- **WHEN** `@pierre/diffs` or Shiki has a new version
- **THEN** no pull request comes, and a person decides when to move them

#### Scenario: Install
- **WHEN** `./setup` installs the packages
- **THEN** every package has the exact version and checksum of the lock file
- **AND** no package runs a script of its own

### Requirement: Check the real design
The checks SHALL apply the `appearance` requirements to the app using one token file in the repository.

#### Scenario: Invalid token use
- **WHEN** a component uses an unnamed design value or an unknown token
- **THEN** the quick check fails with the file, line and offending value

#### Scenario: Missing color or poor contrast
- **WHEN** a color is missing in a theme or text contrast falls below 4.5 to 1
- **THEN** the quick check fails with the theme and token names
- **AND** for contrast it reports the measured ratio, including for highlighted words in code

#### Scenario: A look that tokens allow and the design does not
- **WHEN** a style sheet uses only tokens, and gives a third weight, an icon its own line, a lone word an underline or a card on the page a shadow
- **THEN** the quick check fails with the file, the line and what to use instead

#### Scenario: Out of reach for the keyboard or hard to read
- **WHEN** a style sheet takes the sign of focus from a control, dims text with opacity, or shows something only under the pointer
- **THEN** the quick check fails with the file, the line and what to use instead

#### Scenario: The app as it is
- **WHEN** the quick check runs on the app without a change
- **THEN** the rules of the look report nothing

### Requirement: Let old habits only shrink
The quick check SHALL count, per file, the React effects, the uses of `any` and the fixed waits in window tests, and SHALL allow no more than the repository already has.

#### Scenario: One more
- **WHEN** a file gets one more of them than `scripts/ratchet.json` allows
- **THEN** the quick check fails with the file, the lines and what to use instead

#### Scenario: One fewer
- **WHEN** a file has fewer than the number allows
- **THEN** the quick check asks to write the lower number down, and gives the command that does it

### Requirement: Spend CI time on the latest change
CI SHALL run the quick checks and the window tests on Linux on every pull request update, including drafts. Before every release it SHALL test on a Mac what only a Mac has: the updater, the keychain and the built app itself.

#### Scenario: Another push
- **WHEN** a new commit arrives on a pull request
- **THEN** CI cancels older runs for that pull request and starts the quick checks and the window tests, in twelve parts at once
- **AND** a result from an earlier commit cannot count for the new one

#### Scenario: A draft becomes ready
- **WHEN** a draft pull request becomes ready and its commit is the same
- **THEN** CI starts no new run, and the results of that commit count

#### Scenario: Merge
- **WHEN** the quick checks or one part of the window tests fails, stops or does not run
- **THEN** the pull request cannot merge

#### Scenario: Rehearsal
- **WHEN** a developer starts "Disk image" for a branch
- **THEN** CI runs the tests and the build of a release on both kinds of Mac, and publishes nothing

#### Scenario: Release
- **WHEN** someone pushes a version tag
- **THEN** each Mac builds the app and tests the updater, the login and that app, and CI makes no release when one fails

#### Scenario: A pull request changes the checks themselves
- **WHEN** CI runs code from a pull request
- **THEN** the job has read-only repository access, no GitLab or signing secrets and no permission to publish a release

#### Scenario: A workflow uses an action
- **WHEN** a workflow names an action
- **THEN** it is an action of GitHub at a full commit hash, with its version beside it
- **AND** no step pastes text from GitHub into its shell line

#### Scenario: A forgotten `test.only`
- **WHEN** a window test on GitHub is marked as the only one to run
- **THEN** the run fails instead of passing with one test
