# States and failures

## Sub-features

Three rows of BUILD.md section 5 on real screens. No access: a card that covers the screen between the band and the status bar, with Back. Offline: the status bar says "You are offline. You can read on." while files read before, marks and new pending comments keep working. Too many requests: the list stays, the line above it and the bar say "GitLab asks cairn to wait.", and the next try waits for `Retry-After`.

Damaged file: when `cairn.db` does not open, or only `cairn.db-wal` is left, a dialog says where it is, before there is a window.

## How to get to it (user POV)

Open a link to a merge request that does not exist, such as `!77` of the parcel project, from the start screen or from Search anything. Click Back. For offline: open the parcel review, read two files, pull the network and read on, then write a comment. For too many requests: stay on the start screen while GitLab answers the list with 429 and click Refresh in the status bar.

## Driving it with Playwright

The cover is `getByRole('main', { name: 'Cannot open the merge request' })`; its card is its `alert`. Offline needs both `page.context().setOffline(true)` (the window) and `fake.change((s) => (s.cut = true))` (main uses Node's fetch, which the offline mode does not touch). For 429 use a fault `{ match: 'merge_requests?state=opened', times: 1, act: 429, wait: 120 }`, install `page.clock` after the list shows, click Refresh and run the clock.

## Gotchas

Behind the cover the screen is `inert`: fill the link field only after Back. A file that was never fetched cannot show offline; read it first. Main retries a 429 by itself when `Retry-After` is 60 s or less, so the list only fails with a longer wait. The fake has list rows only with `others` and a reviewer, as in `tests/merge-request-list.spec.ts`.

“No access blocks shortcuts” checks v and Search anything with Back focused, then v again after Back.

“Too many requests” now checks the card and its Retry button above the retained list. “Offline” checks the local storage message before and after the first pending comment.

“Not on this computer” cuts the fake GitLab and opens !77, which was never stored, from Search anything and from the start screen. Then !12, opened before, still opens.

“Damaged database” writes other words over `cairn.db` before the start. `start(…, { answers })` gives the buttons to choose, through `tests/answer-dialog.cjs`. In every other test a dialog stops the app.

“Page that cannot be drawn” makes one function of the window throw, because no text is known that stops a page. Put the function back before “Back to the list”.
