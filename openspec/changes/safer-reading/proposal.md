# Proposal

## Why

A reader trusts that cairn shows everything that matters about a file. This change goes on from `odd-text-2`.

## What Changes

- A label above a file says that a new file is a link to another place or a program, and that the mode of a file changed.
- cairn stops reading a picture or a text of the repository at its limit. The words on the screen stay the same.
- cairn always checks the certificate of GitLab, also when `NODE_TLS_REJECT_UNAUTHORIZED` is set in the terminal.
- The guide for agents downloads the install script to a new folder that only the user can write in.

It is ready when each scenario below has a test that passes.

## Capabilities

### New Capabilities

- `file-modes`: what cairn says about the mode of a file.

### Modified Capabilities

- `markdown-view`: a large picture or text of the repository.
- `start-and-connection`: the certificate of GitLab.
- `mac-app`: the guide to install it with an agent.

## Impact

- Shared: `files.ts` knows the modes and their words. `same-edit.ts` and `viewed.ts` use them.
- Main: `gitlab.ts` and `reviews.ts` read the files again when an older cairn stored them without the mode. `rawUpTo` in `gitlab.ts` reads up to a limit.
- Renderer: a label in `Review.tsx`, and a sentence in `SameEdit.tsx`.
- No new dependency, no new token. `overrides` in `package.json` gives OpenSpec a newer `skills`. It is only for `./check`, and can go when OpenSpec asks for that version itself.

## Open Questions

None.
