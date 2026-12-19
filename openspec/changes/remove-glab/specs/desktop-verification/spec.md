# Spec Delta

## MODIFIED Requirements

### Requirement: Check the limits of a review
The tests SHALL observe requests and side effects during the review. They SHALL fail on any unexpected access, even if the screen looks right.

#### Scenario: Read only
- **WHEN** the runner opens, refreshes and marks files as viewed in version one
- **THEN** the local service sees the expected reads and only GET requests, the read method used by cairn
- **AND** the run fails on any attempt to reach the internet

#### Scenario: Keep a login private
- **WHEN** the test signs in with cairn's own login and a unique invented token
- **THEN** the test checks that only the matching local GitLab service receives it, even after a redirect to another address
- **AND** the token is absent from the screen, cairn's saved state, logs and evidence

#### Scenario: Untrusted content
- **WHEN** a description, comment, Markdown file or Mermaid diagram contains active content, a local file link or an external image
- **THEN** the test checks that no script runs, no local file opens and no desktop command runs
- **AND** the app requests no external image without a user action
