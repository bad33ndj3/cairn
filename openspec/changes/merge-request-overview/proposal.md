# Proposal

## Why

The start screen only knows merge requests that were opened in cairn before. To find new work, the user still has to look in GitLab or wait for a message.

## What Changes

- Show all merge requests that need you, grouped by what they wait for.
- Show per merge request the next step, risk, progress, open threads, approvals and pipeline.
- Search, choose a project, or paste a link in the same field.
- Bring all settings together on one page.
- Help a new user to connect, choose projects and choose a theme.
- Work with gitlab.com only, with cairn's own login, as the rest of cairn does now.

This change is ready when a user can start the day in cairn and find every merge request in their projects that waits for them.

Build in this order. First "Waiting for your review", "Your merge requests" and the choice of projects. Then "Waiting for the author" and "No reviewer yet". Then the settings page and the first setup.

Not in this change:

- Notifications from the computer.
- Merge requests from projects that the user did not choose, unless the user is the author or a reviewer.

## Capabilities

### New Capabilities

- `overview`: the list of merge requests and its groups.
- `settings`: one page for appearance, reading, accounts and projects.
- `first-setup`: the first steps of a new user.

### Modified Capabilities

None. The start screen keeps the field for a link and the recent list. When the user is signed in, the overview comes between the field and the recent list. Without chosen projects it shows only the groups that need no project, and offers to choose projects.

## Impact

- Asks GitLab for much more data than one merge request. The list has to stay fast with many projects.
- The risk column needs a reading order in the description. Without one it stays empty.
- The button that copies the skill uses `skills/reading-order`, which is already on main.
