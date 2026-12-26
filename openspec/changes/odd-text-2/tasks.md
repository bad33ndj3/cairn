# Tasks

Names between quotes are scenarios in `specs/`. Tests use the fake GitLab with invented data.

## 1. The Checks card

- [x] 1.1 The lines for approvals and the branch have a state for "not known". Verify "What GitLab did not say" in `src/shared/checks.test.ts`.

## 2. The reading order

- [x] 2.1 Every line is a step, a used heading, or a skipped step with its words. Verify "Line that is not used" in `src/shared/reading-order.test.ts` and `tests/reading-order.spec.ts`.
- [x] 2.2 Only the block that is used leaves the description. Verify "the block is left out of the description, and nothing else" in `src/shared/reading-order.test.ts`.
