# Proposal

## Why

A user who reads, decides and comes back sometimes has to guess what comes next:

- After a push, cairn opens the old version in the file of last time. It takes a banner, a click and a page that says "Nothing changed in this file" to get to what is new.
- After the last file and the decision, the blue button still says "Finish review". The way back to the list is a small link at the top.
- A file opens, and Space, Page Down and End do nothing until the user clicks in the text.
- On a page that says "Nothing changed in this file", the key `v` marks the file as viewed, while its text is not on the screen.
- Side by side, `n` stops at the line that is gone. A comment from there lands on the old line.
- Signed out, the titles under "Recently opened" are cut to a few letters.
- Without an answer from GitLab, a click on a merge request only says "GitLab did not answer." The user cannot know that another one would open.

## What Changes

- When the open file is the same in the newest version and the user did nothing yet, cairn shows the newest version at once.
- Above a file without news stands "Next changed file: worker.ts". The banner button "Show what is new since your review" goes to that file too.
- After the decision, the same place offers "Back to merge requests".
- A file that opens takes the focus when nothing else has it, so those keys read on at once.
- On a page without news, `v` goes to the next changed file and marks nothing.
- Side by side, `n` stops at the new line of a change.
- Signed out, "Recently opened" leaves out the project, so the title fits.
- Without an answer from GitLab, a merge request that was never opened says that it is not on this computer.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `finishing-a-review`: the next step after a decision.
- `appearance`: the keyboard in a file that just opened.
- `return-visit`: the way to what is new, and a file without news.
- `code-diff`: where the next change is.
- `start-and-connection`: the titles under "Recently opened", and a merge request that is not on this computer.

## Impact

- The screens, and one message from the main process. No new dependency, no new token, nothing else is stored or sent.

## Open Questions

None.
