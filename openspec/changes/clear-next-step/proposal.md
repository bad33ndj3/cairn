# Proposal

## Why

A user who reads, decides and comes back sometimes has to guess what comes next:

- On a page that says "Nothing changed in this file", the key `v` marks the file as viewed, while its text is not on the screen.
- Signed out, the titles under "Recently opened" are cut to a few letters.

## What Changes

- On that page, `v` goes to the next changed file and marks nothing.
- Signed out, "Recently opened" leaves out the project, so the title fits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `return-visit`: a file without news.
- `start-and-connection`: the titles under "Recently opened".

## Impact

- Renderer only. No new dependency, no new token, nothing else is stored or sent.

## Open Questions

None.
