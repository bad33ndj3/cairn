# Coming back to a review

## Sub-features

See how many commits came after your last review. Show only those changes, also after a rebase. See what happened to each of your threads: lines changed, removed or the same, with the answers. Go to the next thread that needs you. The merge request opens at the place where you stopped: in a file, and also in the conversation.

## How to get to it (user POV)

Review a merge request with Request changes. Let the author push a commit. Open the merge request again. The conversation says "1 new commit since your review". Choose "Since your review", or press t for the next thread.

## Driving it with Playwright

Make the fake with `createFake(files)` and `fake.decide('requested changes')`, then `fake.push('second', files)`. Open the link. Read the region named "Since your review". Click the buttons "Since your review" and "All changes" and wait for `aria-pressed="true"`. A thread reads `main .thread`.

## Gotchas

After a restart in a file that is the same in the newest version, cairn takes that version by itself, unless the user did something first. Hold `merge_requests/12` in the fake to act before the answer comes, or `/raw` to act while cairn compares the text. A picture, or Markdown with a picture, always waits for the user. A file that did not change since the review says so and offers the next file. There, `v` goes to that file and marks nothing. Names of files that left the merge request stand under the list in Files, and beside the conversation when no other file changed. When the old version is gone in GitLab, only all changes are shown, with the reason. Changes from the target branch after a rebase are not new. What happened to the lines comes card by card: two at a time from the top of the page, with 4 texts at once. A click on a file goes first, and so does a resolved comment that the user opens. So the last of 12 cards can take seconds on a slow fake; `afterTenCommits()` in [load.ts](../../../../tests/load.ts) makes them. Scroll with the mouse wheel: cairn only keeps a place that the user chose.
