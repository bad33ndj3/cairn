# Proposal

## Why

A reader trusts that cairn shows everything that matters about a file. This change goes on from `odd-text-2`.

## What Changes

- A label above a file says that a new file is a link to another place or a program, and that the mode of a file changed.

It is ready when each scenario below has a test that passes.

## Capabilities

### New Capabilities

- `file-modes`: what cairn says about the mode of a file.

## Impact

- Shared: `files.ts` knows the modes and their words. `same-edit.ts` and `viewed.ts` use them.
- Main: `gitlab.ts` and `reviews.ts` read the files again when an older cairn stored them without the mode.
- Renderer: a label in `Review.tsx`, and a sentence in `SameEdit.tsx`.
- No new dependency, no new token.

## Open Questions

None.
