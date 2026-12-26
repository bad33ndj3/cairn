# Proposal

## Why

Somebody who reads a change trusts what cairn says about it. In a few places cairn said something that it did not know, or left something out without a word. This change goes on from `odd-text`.

## What Changes

- The Checks card says "Approvals not known" and "Conflicts not known" as long as GitLab did not say it.
- A line of the reading order that is not a step shows with its own words, below the skipped steps. A second reading order stays in the description.

It is ready when each scenario below has a test that passes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `conversation`: what the Checks card says when it does not know.
- `reading-order`: lines that are not used.

## Impact

- Shared: `checks.ts` and `reading-order.ts`, and with that the script of the `reading-order` skill.
- Renderer: `ReadingOrder.tsx`.
- No new dependency, no new token.

## Open Questions

None.
