# App frame

## Sub-features

The band on top of every screen: stones mark, wordmark, moving contour lines and a search field that opens Search anything. In a merge request also "Merge requests" (back), the project and number, and Open in GitLab. The status bar at the bottom: Refresh, the account, and at the right end "Pipeline failed" and pending comments. It is quiet while the screen is up to date. Words come with a problem, or when the last answer of GitLab is older than 2 minutes in a merge request or 10 minutes in the list ("12 min behind").

## How to get to it (user POV)

Start cairn. The band and the bar are there on the start screen. Open the parcel link: the band gets the way back and Open in GitLab, and the bar stays the same: the time of the last check is the tooltip of Refresh. Write a comment and add it to the review: the bar counts it. Cut the network: after the next look the bar says "GitLab does not answer. cairn keeps trying.", and after two missed looks also "2 min behind".

## Driving it with Playwright

Use `header.band` and `footer.status-bar`. The search field is a `searchbox` named after its placeholder. Install `page.clock` before opening a merge request, then cut the fake with `fake.change((s) => (s.cut = true))` and run the clock 30 s for one look. The words of a problem are in the bar's `role="status"`. `.status-bar .sb-check` is the wrapper of Refresh: `data-check` is `confirmed`, `checking`, `stored` or `failed`, `data-checked` is the time of the last answer, and `title` is the tooltip. "12 min behind" is `.status-bar time[datetime]`, and only there while the screen is behind. To hold a check, set `s.hold` in the fake to a part of the path. Read `animation-name` and `animation-play-state` of `.wave` for the contour lines; `page.emulateMedia({ reducedMotion: 'reduce' })` stops them.

## Gotchas

After one failed look the next one waits 60 s, not 30. The live region in the bar is always there and empty when nothing is wrong, so `getByRole('status')` in the bar has text `''`. Refresh is its own button named "Refresh" and is never disabled. In a merge request a look by itself does not touch the button at all; in the list the button gets the class `turning`. The fake clock starts at install, and main's real clock can be ahead of it. The narrow window test resizes with `BrowserWindow.setContentSize`.
