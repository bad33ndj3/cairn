# Proposal: the requirement stays

## Why

The spec says "at most 8 times". Three files later, at the loop, the reviewer does not know anymore if that was 8 attempts or 8 repeats. In a counted review of 25 files, one check of the spec against the code took 8 steps: doubt, search, type, choose, open, close the search, go back, and find the line again.

## What changes

- On a page of text, the reviewer pins a sentence, a list item, a requirement or a whole scenario.
- The pinned text stands in one quiet strip above every file of code, with the file and the version it comes from.
- After a push, cairn compares the pinned text with the new version, and says so when it changed or when the file is gone.

## Not in this change

- More than one pinned text.
- Pinned texts in Finish review.
- A link between a requirement and its code that the author or an agent makes. The reviewer chooses what to check.
- Pinning lines of code.

## Ready when

- After one time pinning, a check of the spec against the code takes 0 steps to see the text, and 2 to visit its place (`p`, `b`). It was 8.
- Without a pinned text, a page of code looks the same as before and does no extra work.
- The tests in `tests/pinned-requirement.spec.ts` pass, and pinning causes no request to GitLab.
