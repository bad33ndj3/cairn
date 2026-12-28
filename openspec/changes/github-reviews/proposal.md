# Proposal

## Why

cairn only reads GitLab. A person who also reviews on GitHub has two places to look for what waits for them, and loses in the second one what cairn does well: calm reading, "since your review", and texts that never get lost. The change `multiple-accounts` made room for this. An account already has a service, a host and a number of its own.

## What Changes

- A user can add a GitHub account beside the GitLab ones, also more than one. cairn shows a code of 8 characters, and the user types it on github.com. No secret is in the app.
- The start screen shows the pull requests that need this account: a review is asked (also through a team), or it is their own. It is the same list with the same sections as for GitLab.
- A pull request opens in the same screens: overview, files, commits, conversation, pipelines and "since your review".
- The user can comment, answer, resolve and finish a review with Comment, Approve or Request changes. A review goes to GitHub as one whole: everything becomes visible at once, or nothing does.
- cairn says "pull request" and "#12" for GitHub, and "merge request" and "!12" for GitLab. **Those, and the name of the service, are the only words that differ.**
- cairn says which accounts and organisations on GitHub it can see, with a link to add one. Without that, a missing organisation looks the same as "nothing waits for you".
- cairn says before the user starts when something is not possible on GitHub, such as taking an approval back.

This change is ready when:

- every scenario in `specs/` has a test that passes against a fake GitHub;
- every request that cairn sends to the fake GitHub fits the published description of the API of GitHub: the address, the fields, the values and the status codes;
- the existing tests for GitLab pass with the same expectations. The only words that change for GitLab are in the search field, which says "paste a link" instead of "paste a GitLab link", and in the sentence about a link that cairn does not know;
- in every test with a GitLab and a GitHub account, no request of one service has the login of the other;
- a test stops cairn, and loses the answer, at each request of sending a review. Nothing is on GitHub twice, and no text is lost;
- the seven measurements in design.md, "Measure first", are done in a real test organisation, and the fake GitHub does what was measured;
- the limits in `tests/speed.spec.ts` stay as they are for GitLab, and the stored list of a GitHub account has the same limit;
- `./check` passes.

Not in this change:

- **Merging on GitHub.** The button opens the pull request on github.com. GitHub only lets an app merge when it may also write code. See question 1.
- GitHub Enterprise Server, and GitHub Enterprise Cloud on an own address (`ghe.com`). Each needs an app of its own.
- One list with GitLab and GitHub together. The list shows one account at a time, as now.
- Pending comments that are visible on github.com before the review is sent. They stay on this computer.
- Viewed files of the website of GitHub. cairn keeps its own marks, as for GitLab.
- The merge queue, dismissing a review of someone else, asking for reviewers and changing labels.

## Open Questions

None of these changes the steps. The advice is what the design does now.

1. Should cairn also merge on GitHub? GitHub asks the permission "Contents: write" for it, and with that permission the login could also change code. Advice: no, not now. "Merge on GitHub" is one click further. It can be added later; then each account and organisation must approve the new permission once.
2. A code to type, or a browser that comes back by itself? The second one is nicer, but GitHub then wants a secret in the app, and cairn is public. Advice: the code. cairn copies it, so it is one paste.
3. May everybody install the app on GitHub, or only its owner? Advice: everybody ("Any account"). Otherwise it does not work for organisations, and not for other users of cairn.

## Capabilities

### New Capabilities

- `service-words`: which words differ between GitLab and GitHub on the screen, and which never do.
- `github-connection`: signing in to GitHub, staying signed in, signing out, which repositories cairn can see, and the limits of GitHub.
- `github-list`: which pull requests need this account.
- `github-reading`: what a pull request shows: versions, files, "since your review", conversation and pipelines.
- `github-writing`: comments, answers, resolving and sending a review on GitHub, and what happens when an answer gets lost.

### Modified Capabilities

- `accounts`: "Which account opens a link" first looks at the service of the link. "The account of an open merge request" says when the band also names the service.

`accounts` is defined in `multiple-accounts`, which is not archived yet. Archive that one first.

## Impact

- Main: new `github.ts`, `github-login.ts` and `github-sending.ts`. From `reviews.ts`, the part that is only true for GitLab moves to `gitlab-sending.ts`, and from `overview.ts` the second way to read the list moves to `gitlab-lists.ts`. `accounts.ts` chooses the parts of an account by its service. design.md lists every file with its reason.
- Shared: new `words.ts`. `link.ts`, `connection.ts`, `threads.ts`, `pending.ts` and `types.ts` learn small things.
- Screens: words come from `words.ts`. The sign-in shows a code. No new kind of button, and nothing moves.
- Tests: a fake GitHub beside the fake GitLab, and a small part of the public API description of GitHub.
- On this computer: a folder `accounts/github_github.com_<number>` for each GitHub account. An older cairn ignores it.
- Outside the code: somebody registers a GitHub App once. It has a public number (the client id), and no secret and no key is made.
- No new dependency at run time. No more access to GitLab than now.
