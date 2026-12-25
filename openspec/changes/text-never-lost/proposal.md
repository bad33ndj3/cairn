# Proposal

## Why

`write-review` promises that text is never lost, that no comment is sent twice, and that the user only approves what is on the screen. Five situations break that promise:

- The answer of GitLab is lost, and the user writes the same words in another thread. cairn takes that one for the lost one, and deletes text that never arrived.
- The user types on while a comment is on its way. When it arrives, the new words are deleted too.
- A summary arrives after all. The panel still shows it, so the user can send it twice.
- The target branch changes without a push. The head commit stays the same, but the changes are others. cairn keeps versions by head commit only, so it mixes the two: a comment goes to another line, text on a file that left the merge request is not stored, a file counts as viewed that nobody read, and an approval goes out for changes that nobody read.
- After such a change, GitLab from 19.7 refuses an approval of that commit until the next push. cairn says that there is a newer version, also when the user reads the newest one.

## What Changes

- A sent answer is only found in its own thread, and a sent line comment only at its own place.
- Words that were typed while a comment was on its way stay as a new text.
- A summary that arrived leaves the panel.
- The head commit and the base commit together name a version, everywhere.
- Approve stops before anything is sent when the target branch changed the version.
- When GitLab keeps refusing the approval, cairn says why, and opens the merge request in GitLab.

Not in this change:

- Approving without the commit when GitLab refuses. Then nothing would check anymore that the approval is for what the user read.
- Two general comments with the same words. Nothing tells them apart.
- The row of a comment at old lines after another target branch: see `design.md`.

Known limits. Each needs a lost answer or another target branch, and something else at the same moment:

- A comment on a new file arrives, its answer is lost, and a push gives the file another name. If GitLab moves the comment to the new name, cairn does not find it, and the user can send it twice. By its source, GitLab 19.7 leaves such a comment at its old place, where cairn does find it. Not tried on a real GitLab.
- A comment does not arrive, the same words do arrive on another line of the same file, and then there is a push. GitLab can move the lines, so only the file and the words are left to compare. cairn takes the second comment for the first, and removes the first text.
- A text on an old line of a file that GitLab shows without a diff, and then another target branch. cairn takes the quote from the screen when the user sends it. In the newer version that can be the text of another line. The line number is still the right one.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `writing-comments`: what counts as arrived, and text on a version that is not the newest.
- `reading-order`: which version a viewed mark belongs to.
- `finishing-a-review`: the summary that arrived, and approving after another target branch.

## Impact

- Shared: `threads.ts`, `types.ts`, `pending.ts`.
- Main: `reviews.ts`, `gitlab.ts`, `check.ts`, `main.ts` (the messages about a review).
- Renderer: the calls that name a version, and `Finish.tsx`.
- No new dependency, no new token, no other table on this computer. What an older cairn stored stays readable.

## Open Questions

None.
