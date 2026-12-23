# Design

## Context

- `src/renderer/Review.tsx` draws the header: title, a state pill, "wants to merge", the decision of the user ("You approved this"), Take back approval, Finish review and two tabs.
- Package `app-frame` moved the way back, `project!iid`, Open in GitLab, the check time and "Pipeline failed" to the band and the status bar.
- The review knows the state, draft, author, branches, the user (`me`), what the user may decide (`standing`), the last decision that GitLab wrote (`reviewed`), the threads, and, after a moment, what is new since the last review (`since`). It does not know the merge state of GitLab.

## Decisions

### 1. Only tabs with a screen

The design draws four tabs: Conversation, Files, Commits and Pipelines. The Commits and Pipelines screens come with package 10. A tab that opens an empty or fake screen breaks trust, and routing Commits to "Since your review" would show changes, not commits, and only for a returning reviewer. So the header shows Conversation and Files until package 10 adds the other two.

### 2. The turn rule

`turnOf()` in `src/shared/header.ts` takes plain facts and gives one sentence with a kind and a tone. The first case that fits wins:

| Case | Sentence | Tone |
| --- | --- | --- |
| Merged | Merged. You can still read and comment. | success |
| Closed or locked | Closed without merging. You can still read and comment. | muted |
| Own, someone else wrote last in open threads | Your turn: answer N threads | attention |
| Own draft | Your draft. Mark it as ready in GitLab when it is done. | muted |
| Own | Your merge request. Waiting for the reviewers. | muted |
| A newer version waits | Your turn: new commits came while you read | attention |
| The user approved | You approved this | success |
| Someone else's draft | Draft. Sam is still working on it. | muted |
| New commits since the review | Your turn: N new commits since your review | attention |
| Only earlier commits changed | Your turn: Sam changed earlier commits since your review | attention |
| The user's threads have answers | Your turn: N of your threads have an answer | attention |
| Requested changes / sent comments / reviewed earlier | You requested changes. Waiting for Sam. | muted |
| Else | Your turn: N files left, M pending comments | attention |

"Approved" comes before new commits, as in the list of package 3 (`groupOf()`): an approved merge request needs nothing from the user. When GitLab drops the approval on a push, `standing.approved` is false and the new commits win.

While "what is new" is not known yet, a reviewer who decided before sees "Waiting for …" for a moment. That is the last thing GitLab said, so it is not wrong.

### 3. Cut a branch in the middle

Branch names often share a start (`feature/`) and differ at the end. `cutMiddle()` keeps both ends around one `…`, at 44 characters, as the design does. The full name is in the tooltip and is what the copy button copies.

### 4. Line counts only when complete

The design shows "+86 −14" right of the tabs. `lineCounts()` counts `+` and `-` lines of the diffs that GitLab gave. When GitLab leaves out a file (`filesMissing`) or a diff (`tooLarge`), the counts would be too low, so they do not show.

### 5. State as a word

STYLE.md says "No tinted badges". The state pill becomes a bold word. The colour sits in the turn sentence (green for merged and approved, amber for your turn).
