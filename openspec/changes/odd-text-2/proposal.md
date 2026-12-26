# Proposal

## Why

Somebody who reads a change trusts what cairn says about it. In a few places cairn said something that it did not know, or left something out without a word. This change goes on from `odd-text`.

## What Changes

- The Checks card says "Approvals not known" and "Conflicts not known" as long as GitLab did not say it.

It is ready when each scenario below has a test that passes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `conversation`: what the Checks card says when it does not know.

## Impact

- Shared: `checks.ts`.
- No new dependency, no new token.

## Open Questions

None.
