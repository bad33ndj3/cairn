# Tasks

Names between quotes are scenarios in `specs/`. Window tests are in `tests/states.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: a cover that keeps the screen behind it

- [x] 1.1 `StateCard`, `NoAccess` and `states.css`; the cover and `inert` in `main.tsx`; Start and Search anything hand a 404 to it. Verify "Merge request that GitLab does not give" with a window test, and the first test of `tests/app.spec.ts`.

## 2. Connection rows

- [x] 2.1 Offline: no banner after adding a comment. Verify "Offline" with a window test.
- [x] 2.2 Verify "Too many requests" with a window test that runs the clock past `Retry-After`.

## 3. Check in the running app

- [x] 3.1 Feature map rows and the page `states.md`.
- [x] 3.2 Screenshots with `verify-cairn` of the no-access screen, the offline bar and the too-many-requests line, in Black at 1440 x 900.
