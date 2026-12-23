# Tasks

Names between quotes are requirements or scenarios in `specs/`. Window tests go in `tests/copy-links.spec.ts` and use the fake GitLab with invented data.

## 1. The riskiest part: a link that comes back to the same comment

- [x] 1.1 `noteLinkOf()` in `src/shared/link.ts`, which refuses a number that is not one of a comment. Verify with `npm run test:rules` that `parseLink()` reads it back.
- [x] 1.2 A pasted link goes to the comment itself. Verify "An answer far down" and "Resolved thread".

## 2. The buttons

- [x] 2.1 One copy button for the source branch, a commit id, the skill and everything new. Verify "Copied" and "Copying fails", and the tests that copy the branch, a commit id and the skill.
- [x] 2.2 The link of the merge request. Verify "Copy the link of a merge request".
- [x] 2.3 The link of a comment. Verify "Copy the link of a comment", "Beside code and text", "Pending comment", "Long conversation", "Point at a comment" and "Keyboard".
- [x] 2.4 The path of a file. Verify "Copy the path of a file".
- [x] 2.5 Add the row "Copy links" to the feature map of verify-cairn, with its page.
- [x] 2.6 The check mark. Verify "Second click", "Button that shows on hover" and "Reduced motion".

## 3. Check in the running app

- [x] 3.1 Screenshots with `verify-cairn` of the header, a comment and the bar of a file, wide and at 640 pixels in every theme. Verify "Narrow window", that nothing overlaps and that no text is hard to read.
