# Merge request header

## Sub-features

The top of a merge request: the title with its number (two lines at most, full title in the tooltip), Finish review top right with "· N pending", the state word with "Sam wants to merge `branch` into `main` · opened …", a button that copies the source branch, "Copy link" (see [Copy links](copy-links.md)), one sentence that says whose turn it is, and the tabs Conversation and Files with counts. Right of the tabs the added and removed lines. The sentence rule is `turnOf()` in `src/shared/header.ts`.

## How to get to it (user POV)

Open the parcel link. The sentence says "Your turn: 3 files left". Write a comment and add it to the review: the sentence and the button count it. Approve in Finish review: "You approved this" in green. A merged merge request says "Merged. You can still read and comment."

## Driving it with Playwright

Use `header.top`. The sentence is `header.top .turn`, its tone a class (`attention`, `success`, `muted`). The branch is the first `header.top .wants code`, with the full name in `title`. Copy is the button named "Copy source branch name"; read the clipboard with `app.evaluate(({ clipboard }) => clipboard.readText())`. Make the cases with the fake: `s.reviewers = [{ user: people.robin, state: 'requested_changes' }]` plus `fake.decide('requested changes')` for waiting, `s.mr.author = people.robin` for your own, `s.mr.state = 'merged'` for merged, and `fake.push(...)` then Refresh for new commits while you read.

## Gotchas

`fake.decide()` alone writes only GitLab's note, so the sentence says "You reviewed this"; "You requested changes" needs the reviewer state too. While "what is new since your review" loads, a reviewer who decided before sees "Waiting for …" for a moment. The Commits and Pipelines tabs show their count once GitLab gave it (see [Commits and pipelines](commits-and-pipelines.md)). The line counts hide when GitLab left out a diff.
