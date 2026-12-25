# Staying up to date

## Sub-features

Look for news every 30 seconds while the window can be seen. Show new comments, answers, resolved threads, approvals and the pipeline without a click. Keep the typed text, the caret and the reading place. Say once that there is a newer version after a new commit. Wait longer when GitLab is offline or asks to wait.

## How to get to it (user POV)

Open a merge request and leave it open. Let someone comment in GitLab. Within 30 seconds the comment is there. The tooltip of Refresh in the status bar has the time of the last look (`.status-bar .sb-check[data-checked]`).

## Driving it with Playwright

Install `page.clock` before opening. Run `page.clock.runFor(30_000)` and wait until the fake log has one more request with `order_by=updated_at`: that is one look. Read the time from `.status-bar time[datetime]`. Hide the window by overriding `document.visibilityState` and sending `visibilitychange`.

## Gotchas

A look only reads, and never sends pending comments. It is skipped while the user refreshes or sends. Problems in the background are a few quiet words, not a banner, unless the user must act, such as an expired login. The time of the window is fake in the test, so scroll waits use the clock too.

Another target branch is a newer version too, with the same head commit. In a test, call `fake.retarget("release", files)`. Its base is `sha("release")`, and `at("head", "release")` names that version.
