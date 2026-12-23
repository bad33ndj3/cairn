# Proposal

## Why

Every screen of cairn has its own top bar today. The start screen has none. The review screen has a grey line with "‹ Merge requests", "Read from GitLab at", Refresh and Open in GitLab. The overview has its own "Checked 12 s ago" and Refresh. A failed pipeline stands next to the branches.

The new design puts one frame around every screen: a band on top and a status bar at the bottom. The band carries the name of the app, the way back and the search field. The bar says how the connection with GitLab is, when cairn last checked, and what waits for the user.

## What Changes

- A band of 44 px (`size-header`) on top of every screen, in `bg-brand` with `on-brand` text. It has the stones mark and the wordmark "cairn", a strip of a hiking map that slides slowly, and a search field.
- In a merge request the band also has "Merge requests" (the way back), the project and number, and Open in GitLab. These leave the review header.
- The map is an invented landscape: height lines with a stronger index line every fifth, a dashed trail with two cairns, and the height of the two highest tops. It slides sideways with CSS only, about 5.8 px per second. It stands still when the system asks for reduced motion and while the window is hidden. It has its own zone between the title and the search field, fades out at both ends, and hides below 1100 px.
- The search field opens Search anything (Cmd+K). What the user types or pastes in it goes to that window. There is no second search.
- A status bar of 32 px (`size-status-bar`) at the bottom of every screen. It shows Refresh and the account, and at the right end a failed pipeline and pending comments. It says nothing about the check while the screen is up to date. It says how far the screen is behind when the last answer of GitLab is older than 2 minutes in a merge request or 10 minutes in the list.
- With the network off, the bar says so after the next check, in a few words, said once. The page keeps the last data with its time. cairn already waits longer after each failure and goes on by itself (`src/shared/watch.ts`); that does not change.
- Refresh of the overview moves to the bar. "Checked 12 s ago" of the overview and "Read from GitLab at" of the review become the tooltip of Refresh.
- "Pipeline failed" moves from the review header to the bar.
- Two tokens: `weight-wordmark` (850) and `space-wordmark` (0.085em, the room before the final n).

This change is ready when:

- the start screen and a merge request show the same band of 44 px and the same bar of 32 px, and the bar touches the bottom of the window;
- with GitLab cut off, the bar says "GitLab does not answer. cairn keeps trying." after one check, the time of the last data stays, and the words go away after the next check that works;
- the map reports `animation-name: none` under reduced motion, is paused in a hidden window, and is gone in a window of 1000 px;
- `./check` passes, apart from the window tests that fail on main under the virtual screen.

Not in this change:

- The Settings button and the top navigation of the design. There is no settings screen yet (package 11).
- The theme, Shortcuts and "Go to anything" buttons in the bar. They only show with `lean="0"` in the design.
- A new look for the list, the review header, the file list and the conversation (packages 3 to 8). The start screen keeps its own field and its "cairn" heading.
- The bar across the top for an expired login, and other rows of the states card that do not belong to the status bar. The review keeps its banners.
- The account name. cairn does not ask GitLab who the user is outside a merge request, so the bar says "you", as the design does.
- New network behaviour. cairn keeps the last data and waits longer after each failure, as it does today.

## Capabilities

### New Capabilities

- `app-frame`: the band and the status bar around every screen.

### Modified Capabilities

None. The change `read-merge-request` still holds `start-and-connection` and `merge-request-conversation`. Two of its scenarios now name the status bar: "Nothing new" (the time after "Checked") and "Failed pipeline in the status bar" (was "Failed pipeline at the top").

## Impact

- Every screen is 76 px shorter: 44 for the band, 32 for the bar. Panels and the update line sit above the bar.
- Window tests that clicked "‹ Merge requests", read `.top time` or looked for the pipeline and the overview time in their old place, now look in the band and the bar.
- No new request to GitLab, nothing new stored, no new dependency.

## Open Questions

- The failed pipeline is drawn in the bar only with `lean="0"`. BUILD.md lists it in this package and in D7. Advice: keep it in the bar, as built, and drop it from the header. The Pipelines tab of package 10 can take over the link later.
