# Proposal

## Why

The first version of cairn can only read. To place a comment or approve, the reviewer still has to open GitLab and find the same place again. This change lets the reviewer do a whole review in cairn.

## What Changes

- Comment on one line, on several lines, on a block of a rendered page, or on a part of a diagram.
- Start another thread on a line that already has one.
- Answer, resolve and reopen existing threads.
- Keep comments pending until the review is finished. Nobody else can see them. A single comment can also be sent at once.
- Go through all pending comments in one list before sending them.
- Finish the review with Comment, Approve or Request changes, and an optional summary.
- Never lose text: not after a wrong click, without internet, after a restart, or when GitLab refuses a comment.

This change is ready when a reviewer can do a whole review without opening GitLab, and loses no text when the connection stops at any moment.

Not in this change:

- Showing what happened to a question after a new commit. That is `return-to-review`.
- Merging. That is `finish-merge-request`.
- Suggested code changes that the author can apply with one click.
- Adding images or files to a comment.

## Capabilities

### New Capabilities

- `writing-comments`: placing, changing, answering and resolving comments.
- `finishing-a-review`: the list of pending comments, the decision, and sending it all.

### Modified Capabilities

- `start-and-connection`: cairn is no longer read only. It writes to GitLab only when the user asks for it.

## Impact

- Needs a GitLab login that is allowed to write.
- GitLab has what this needs: comments on several lines, private draft comments, sending all drafts at once with a summary, and approving a fixed commit. Sources: [threads](https://docs.gitlab.com/api/discussions/), [draft comments](https://docs.gitlab.com/api/draft_notes/), [approvals](https://docs.gitlab.com/api/merge_request_approvals/).
- Request changes blocks merging only in GitLab Premium and Ultimate. GitLab turns it into a normal comment when the user is not allowed to request changes. Source: [reviews](https://docs.gitlab.com/user/project/merge_requests/reviews/).
- Text that is not sent yet is stored on the user's own computer.

## Open Questions

- Are pending comments also stored in GitLab as draft comments? Advice: yes, with a copy on the computer. Then they also show up in GitLab itself, and on another computer.
