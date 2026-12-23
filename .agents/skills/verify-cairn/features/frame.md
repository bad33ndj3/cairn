# App frame

## Sub-features

The band on top of every screen: stones mark, wordmark, moving contour lines and a search field that opens Search anything. In a merge request also "Merge requests" (back), the project and number, and Open in GitLab. The status bar at the bottom: the connection and account, "Checked … ago" with Refresh, "Pipeline failed" and pending comments.

## How to get to it (user POV)

Start cairn. The band and the bar are there on the start screen. Open the parcel link: the band gets the way back and Open in GitLab, and the bar shows the time of the last check. Write a comment and add it to the review: the bar counts it. Cut the network: after the next look the bar says "GitLab does not answer. cairn keeps trying."

## Driving it with Playwright

Use `header.band` and `footer.status-bar`. The search field is a `searchbox` named after its placeholder. Install `page.clock` before opening a merge request, then cut the fake with `fake.change((s) => (s.cut = true))` and run the clock 30 s for one look. The words are in the bar's `role="status"`; the time is `.status-bar time[datetime]`. Read `animation-name` and `animation-play-state` of `.wave` for the contour lines; `page.emulateMedia({ reducedMotion: 'reduce' })` stops them.

## Gotchas

After one failed look the next one waits 60 s, not 30. The live region in the bar is always there and empty when nothing is wrong, so `getByRole('status')` in the bar has text `''`. Refresh is its own button named "Refresh"; the time next to it is text. The fake clock starts at install, so "Checked 0 s ago" can stay at 0 while main's real clock is ahead. The narrow window test resizes with `BrowserWindow.setContentSize`.
