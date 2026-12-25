# Tasks

Names between quotes are scenarios in `specs/`. Tests use the fake GitLab with invented data.

- [x] 1. "Recently opened" leaves out the project when the user is signed out. Verify "Recently opened while signed out" in `tests/settings.spec.ts`.
- [x] 2. A page without news marks nothing. Verify "Viewed on a page without news" in `tests/clear-next-step.spec.ts` ("File that is not new" and "A file without news").
- [x] 3. After the decision, the card leads back to the list. Verify "Back to the list after a decision", "Back to the list beside Merge" and "Something new after the decision" in `tests/clear-next-step.spec.ts` (group "After the decision").
- [x] 4. `n` goes to the new line. Verify "Next change side by side" and "Next change that only removes a line" in `tests/clear-next-step.spec.ts` ("Side by side: n goes to the new line").
- [x] 5. The keys that scroll work in a file that just opened. Verify "Read on in a file that just opened", "Read on from the place of last time" and "The focus is somewhere else" in `tests/clear-next-step.spec.ts` (group "Read on with the keyboard").
- [x] 6. A merge request that was never opened says so without an answer from GitLab. Verify "Never opened, and GitLab does not answer" in `src/main/open-first.test.ts` and `tests/clear-next-step.spec.ts` ("Not on this computer").
