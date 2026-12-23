# Proposal

## Why

BUILD.md section 5 lists the states the app must handle, each with a place on a real screen and a test. Three rows of packages that are already built miss that:

- "No access, or the merge request does not exist" must take the full screen with Back. Today it is only a red line on the start screen.
- "Offline" must show in the status bar while reading goes on. Today only a unit test of the bar's words covers it.
- "GitLab says too many requests" must show in the status bar and in the line above the list. Today only unit tests of `listLine` and `retryIn` (the wait before the next try) cover it.

## What Changes

- A merge request that GitLab does not give (HTTP 404: it does not exist, or the account has no access) covers the screen between the band and the status bar with one state card: an icon, "You cannot open !77 in group/project", "It does not exist, or your account has no access." and Back. Back goes to where the user was: the start screen with the typed link, or the merge request that was open. It works the same from the start screen and from Search anything.
- The card is the pattern of the States screen of the design. A small `StateCard` component and `states.css` hold it, for later states.
- While the computer is offline, a comment that is added stays pending on this computer without the red banner of the review: the status bar already says "You are offline. You can read on."
- Window tests for all three rows, against the fake GitLab.

This change is ready when:

- each of the three rows has a window test that passes, and the first test of `tests/app.spec.ts` still checks the no-access words;
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- The other rows of section 5. They belong to the packages named in the brief.
- Telling "does not exist" from "no access". GitLab answers 404 for both, on purpose.
- A Try again on the no-access screen. Trying again gives the same 404.

## Capabilities

### New Capabilities

- `states-and-failures`: where cairn shows no access, offline and too many requests, and what keeps working.

### Modified Capabilities

None. The behaviour of the bar (`app-frame`) and the list line (`merge-request-list`) is the same; this change only adds the scenarios and their tests.

## Impact

- Renderer: `StateCard.tsx` (new), `states.css` (new), `main.tsx` (the cover and Back), `Start.tsx` and `SearchAnything.tsx` (hand a 404 to the cover), `Review.tsx` (one line: offline, no banner after adding a comment).
- Tests: `tests/states.spec.ts` (new), the first test of `tests/app.spec.ts` clicks Back after the no-access card.
- No new GitLab call, no new dependency, no new token.

## Open Questions

- Should Escape also mean Back on the no-access screen? Advice: not now. Escape already closes Search anything and the Cmd+F bar, and one key with two meanings on one screen confuses.
