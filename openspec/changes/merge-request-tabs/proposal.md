# Proposal

## Why

A reviewer who works on a few merge requests at the same time goes through the list for every switch. The browser has tabs for that, and cairn does not.

Nobody knows yet whether tabs help in cairn. So this is an experiment, and it is off until the user turns it on.

## What Changes

- Settings gets a part "Experimental" with the switch "Tabs for merge requests". It is off by default. Off is the app of today.
- With the switch on, every merge request that the user opens gets a tab in the band, until the user closes it.
- Search anything has the open tabs in a group of their own, and a choice to turn the switch on or off.
- A review opens where the user stopped in the conversation too. cairn already did that for a file. This is also so without tabs.

It is ready when each scenario below has a test that passes, and the tests of before pass unchanged.

## Capabilities

### New Capabilities

- `merge-request-tabs`: tabs for the merge requests that the user has open.

### Modified Capabilities

- `settings-page`: the part with experiments.
- `return-visit`: the place in the conversation.
- `speed`: back to a tab, and what tabs ask of GitLab.

## Impact

- Renderer: the rules are in `src/shared/tabs.ts`, the state in `src/renderer/tabs.ts`, and what the user sees in `src/renderer/TabStrip.tsx`.
- Main: two calls for the tabs of an account, and one more field in the stored place of a review. No new table.
- No new dependency, no new token, nothing else is sent.

## Not in this change

- A sign on a tab when something is new there.
- Reading ahead what a tab in the background will show.
- Another order of the tabs, and a way to bring a closed tab back.

## Open Questions

None.
