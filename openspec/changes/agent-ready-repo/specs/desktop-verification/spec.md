# Spec Delta

## Purpose

Lets an agent repeat a review in the running desktop app without a GitLab account.

## ADDED Requirements

### Requirement: A review without internet
The test runner SHALL start the real app from the current worktree, including uncommitted edits. It SHALL replace only the external login and GitLab service with local substitutes using invented data.

#### Scenario: No account
- **WHEN** a run starts after setup with internet access blocked
- **THEN** the agent can paste the sample link and read a nine-file review through the usual screens
- **AND** the app uses its normal request handling, Markdown display and local storage
- **AND** the run never reads the user's login, projects or history

#### Scenario: A sample is missing
- **WHEN** the app asks for a reply the local service does not have
- **THEN** the test fails with the missing request and the step that needed it
- **AND** the app makes no attempt to contact a real host

#### Scenario: Normal launch
- **WHEN** someone opens a link in the normal app
- **THEN** neither the link nor the review content can switch the app to test data or enable remote control

#### Scenario: Expired login
- **WHEN** the local service refuses a refresh because the login expired
- **THEN** the test checks that the current page stays readable and asks the user to sign in again

### Requirement: Independent runs
Each run SHALL own its processes, window, temporary settings, storage, network ports and evidence folder.

#### Scenario: Check before driving
- **WHEN** the agent runs the skill's read-only check, called `doctor`
- **THEN** it checks that the window belongs to this run, matches the current source, accepts a link and has the sample service ready
- **AND** a stale build or another run's window stops the test with instructions to restart this run

#### Scenario: Two simultaneous reviews
- **WHEN** two worktrees open the same review, mark different files and restart their apps
- **THEN** each shows only its own marks and last position
- **AND** the user's normal session stays unchanged

#### Scenario: Cleanup after success or failure
- **WHEN** a run ends, fails or is interrupted
- **THEN** cleanup stops only the processes it started and removes only its temporary data
- **AND** its evidence remains available and another run can continue

### Requirement: Proof through the window
The runner SHALL use the controls and keys a reviewer uses. It SHALL find controls by their names or roles and check the effects of each action.

#### Scenario: Interrupted review
- **WHEN** the runner stops at a known sentence or line in each of the nine files and restarts cairn with the local GitLab service unavailable
- **AND** it chooses to continue after each restart
- **THEN** it checks the file, the sentence or line, its position in the window and the exact set of viewed files each time
- **AND** it covers a sentence below a late-loading diagram and a wrapped code line, with some files left unmarked

#### Scenario: Narrow and wide windows
- **WHEN** the runner opens code at 1000 pixels wide and at 1440 pixels wide in dark, light and OLED themes
- **THEN** it checks that the page fits, the narrow view starts inline and the wide view keeps the chosen layout
- **AND** it uses the keyboard to reach the next change and checks where focus lands

#### Scenario: See the old words
- **WHEN** the runner clicks “Show old text” in a changed spec
- **THEN** it checks that the expected old and new words appear
- **AND** switching it off hides the old words again

#### Scenario: Inspect a result
- **WHEN** a desktop test passes or fails
- **THEN** it saves window screenshots before and after the action, or the last available image on failure
- **AND** a report records the build, scenario, window size, theme, steps, expected and actual effects, and result
- **AND** the run prints the path under `.verify/evidence/<run>/`, which Git ignores
- **AND** GitHub keeps the report and screenshots for failed runs

### Requirement: Check the limits of a review
The tests SHALL observe requests and side effects during the review. They SHALL fail on any unexpected access, even if the screen looks right.

#### Scenario: Read only
- **WHEN** the runner opens, refreshes and marks files as viewed in version one
- **THEN** the local service sees the expected reads and only GET requests, the read method used by cairn
- **AND** the run fails on any attempt to reach the internet

#### Scenario: Keep a login private
- **WHEN** the test gives `glab`, the GitLab command line tool, an isolated profile with a unique fake access token
- **THEN** the test checks that only the matching local GitLab service receives it, even after a redirect
- **AND** the token is absent from the screen, cairn's saved state, logs and evidence

#### Scenario: Untrusted content
- **WHEN** a description, comment, Markdown file or Mermaid diagram contains active content, a local file link or an external image
- **THEN** the test checks that no script runs, no local file opens and no desktop command runs
- **AND** the app requests no external image without a user action
