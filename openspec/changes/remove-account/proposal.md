# Proposal

## Why

Signing out keeps the code of the last merge requests on this computer, and cairn did not say that or offer to remove it. This change goes on from `safer-reading`.

## What Changes

- Settings says that the code stays after signing out.
- Each account in Settings has a button that removes everything that cairn stored of it, after a question.
- When cairn could not read the login that it had to end, it says that GitLab was not told. That is also so for a normal sign-out.
- A damaged file that cairn put aside stays. The question names it, because texts of any account can be in it.

It is ready when each scenario below has a test that passes.

## Capabilities

### Modified Capabilities

- `accounts`: removing everything of an account, and a sign-out that GitLab did not hear.
- `settings-page`: the words about what stays, and the button.

## Impact

- Main: `accounts.ts` has the order of a removal. `store.ts` keeps other programs out during the move, takes files out of cairn, and removes only those. `oauth.ts` ends a login as a part of something larger.
- Preload: one more function, `removeAccount`.
- Renderer: the button and the question in `Settings.tsx`.
- No new dependency, no new token, no change of the tables.

## Open Questions

None.
