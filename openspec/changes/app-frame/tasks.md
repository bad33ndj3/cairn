# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes.

## 1. The riskiest part: the connection in the bar

- [x] 1.1 Write the rule of the connection in `src/shared/connection.ts` with unit tests. Verify "Network off" and "Too many requests" with `npm run test:rules`.
- [x] 1.2 Let the review and the overview tell their facts to the frame. Move the time of the check, Refresh, the failed pipeline and the pending comments to the bar. Verify "Network off", "Failed pipeline" and "Same frame on every screen" in `tests/frame.spec.ts`, and that "Offline" and "Nothing new" in `tests/watch.spec.ts` still pass.

- [x] 1.3 Make the bar quiet until the screen is behind. Write the rule in `src/shared/behind.ts` with unit tests, and take the name of the service from one place in `src/shared/connection.ts`. Verify "Behind in a review", "Back after a hidden window", "The list" and "Reduced motion in the bar" in `tests/frame.spec.ts`, and that `tests/speed.spec.ts` still sees when GitLab confirmed the list.

## 2. The band

- [x] 2.1 Draw the band with the mark, the wordmark, the way back, the path and Open in GitLab. Add the tokens `weight-wordmark` and `space-wordmark`. Verify "Same frame on every screen".
- [x] 2.2 Let the search field open Search anything. Verify "Search from the band".
- [x] 2.3 Move the contour lines with CSS. Verify "Calm contour lines".
- [x] 2.4 Replace the eight waves with a strip of a hiking map from `src/shared/height-map.ts`, with rule tests for the lines and the join. Verify "A strip of a hiking map", "Reduced motion", "Hidden window" and "Narrow window" in `tests/frame.spec.ts`, and look at the band in all three themes.
- [x] 2.5 Make the picture before the build, in `src/shared/height-map.made.ts`, so the app computes nothing at start. Verify with the rule test that compares the file with `heightMap()`, and with the start test in `tests/speed.spec.ts` against main.

## 3. Check in the running app

- [x] 3.1 Take screenshots of the start screen and a merge request, also with GitLab cut off, with `verify-cairn`. Verify that no text stands on the lines, and that the band and the bar look the same on both screens.
