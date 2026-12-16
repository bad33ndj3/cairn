# Proposal

## Why

cairn shows files in the order that stands in the merge request description, but somebody has to write that order. The coding agent that made the change knows best where to start and what is risky. It needs clear instructions to write that down in the right format.

## What Changes

- Add a skill, a file with instructions for a coding agent, that writes the reading order in the description.
- The agent gives every file a level and a short reason, and points at the lines that need attention.
- The agent updates the order after new commits, and leaves the rest of the description alone.

This change is ready when an agent can write an order for three real merge requests that cairn reads without a skipped step. One has an OpenSpec change, one has only code and one has more than 50 files.

Not in this change:

- AI inside cairn. The agent of the author does this work.
- A review by the agent. The skill says where to look, not whether the code is good.

## Capabilities

### New Capabilities

- `reading-order-skill`: how an agent writes and updates the reading order.

### Modified Capabilities

None.

## Impact

- Build this early: right after the part of `read-merge-request` that reads the format, and before its screens. The first version then has real reading orders to show.
- Depends on the format in `reading-order` from `read-merge-request`.
- The block is also visible to people who read the description in GitLab, so it has to be readable there.
