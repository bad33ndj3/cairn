# Updates

## Sub-features

Look for a new version quietly, download and check it, say only when asked, and swap the app when cairn quits or on "Restart now".

## How to get to it (user POV)

A release build in `/Applications` looks by itself one minute after the start. Choose "Check for Updates…" in the cairn menu, or "Check for updates" beside the version in Settings, to look at once and see the state in the quiet line in the lower left corner.

## Driving it with Playwright

Run `npm run test:app -- tests/app-updates.spec.ts`. The [update tests](../../../../tests/app-updates.spec.ts) serve an invented release from a [fake feed](../../../../tests/fake-feed.ts) on `127.0.0.1` and pass it as `CAIRN_TEST_FEED`. A tiny invented `cairn.app` in the temporary folder plays the app in `/Applications` (`CAIRN_TEST_TARGET`). `CAIRN_TEST_FIRST_CHECK` shortens the first minute. The menu choice is clicked through `Menu.getApplicationMenu()`.

## Gotchas

macOS only: the updater needs `ditto`, `codesign` and `plutil`. Never point a test at github.com or at `/Applications`. The app refuses a target outside the temporary folder. With a test target the swap script writes `update-swap` and `update-swap.open` into the data folder instead of running `open`. Versions come from `package.json`, so a version bump does not break the tests. The fixture checks that the updater asked only `127.0.0.1`. This does not prove a real update: that is an owner task.
