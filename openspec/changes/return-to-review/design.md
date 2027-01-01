# Design

## Context

cairn places comments and sends whole reviews. See `proposal.md` for the scope. This design is about coming back: what is new since the last review, and what happened to a question.

The facts below were tried on gitlab.com 19.8, in a private test project, with a real review, a real commit and a real rebase.

- GitLab keeps a version for every push. `GET versions` gives them with the newest first, with the head, the base and the moment of the push. `GET versions/:id` also gives the commits and the diffs.
- A rebase gives every commit a new id. The moment it was written and the message stay the same. Commits of the target branch are not in the list.
- GitLab writes each decision as news between the comments: "approved this merge request", "requested changes" and "left review comments". Each has a time and a person.
- The field `created_at` of a reviewer is the moment that somebody asked for the review. It says nothing about the last review.
- A thread goes along to a new version when its line is the same. When its line changed, the thread stays at the old version, and GitLab writes "changed this line in version 2 of the diff" in it.
- Of a thread on more lines, GitLab only looks at the last one. When another line changed, the thread goes along to the new version, and GitLab writes nothing.

## Goals / Non-Goals

**Goals:**

- The user never misses a change. When cairn is not sure, it shows more and not less.
- Opening a merge request stays as fast as it was.
- The rules are plain functions that can be tested without a window and without GitLab.

**Non-Goals:**

- Deciding whether an answer is good.
- Comparing two versions that the user chooses.

## Decisions

### 1. What counts as your last review

| What the user did | Is it a review? |
| --- | --- |
| Approve, Request changes or Comment in cairn | Yes, of the version on the screen |
| Approve, request changes or submit a review in GitLab, or on another computer | Yes, of the version that was the latest at that moment |
| "Send now" for one comment | No |
| Take back an approval | It changes nothing. The user did read that version |

The news of GitLab comes first, because it knows every program and every computer. It only has a time. So cairn also remembers its own reviews, with the exact version that was on the screen. A decision in GitLab after that one counts again.

"Send now" is one question, often before the user read the rest. When it would count, cairn could hide changes that nobody read.

### 2. Only texts decide what is new

```text
text at your review ──▶ add what came from the target branch ──▶ compare with the text of now
```

- A file is new when the text is different after that step. So a rebase alone gives nothing new.
- The same step gives the old side of every view: code, Markdown pages and OpenSpec files.
- A line that both the target branch and the author changed stays as the user read it. So it shows as new.
- Most files need no request. When the changed lines of a file are the same in both versions, its text is not read.

Comparing the two commits in GitLab is simpler, but after a rebase it shows all changes of the target branch.

### 3. New commits

A commit is new when the reviewed version had no commit with the same id, or with the same message and moment of writing. When the author changed an earlier commit, there can be new changes without a new commit. Then cairn says "The author changed earlier commits since your review".

### 4. It comes after the page

Opening asks GitLab nothing more than before: the news of the decision is already in the comments. The page opens with all changes. Then cairn asks for the versions, and the line above the files appears. Without a review, it asks nothing. One push gives one answer, and cairn keeps it until the next push.

### 5. Two views, one new text

Both views show the same new text. Only the old side is different. That is why most things stay the same:

- A comment on a new line gets its place from the real diff of the merge request. So GitLab accepts it, and it stands at the same line in both views.
- An old line in "Since your review" is not an old line in GitLab. The user cannot comment there, and cairn says what to do.
- Marks for viewed files, pending comments and the numbers of the reading order are the same.
- The place of the reader is kept as a new line. A place on old text goes to the nearest new line.
- A link to a file without new changes goes to "All changes".

cairn always opens with all changes. The other view is a choice of this visit.

### 6. What happened to a question

cairn reads the file at the version of the thread and at the version of now, and follows the lines. GitLab says nothing when a line inside a longer thread changed. So for those threads cairn takes the version that was there when the thread was written.

| The lines | What the thread shows |
| --- | --- |
| Changed | The old lines, the new lines, and the commit |
| Removed | The old lines, "These lines were removed", and a link to the place |
| The same, with an answer | "The lines did not change" |
| A removed line that is in the file again | The old line, and where it is now |

- To find the commit, cairn reads the file after each commit, at most 20. With more commits the name is left out.
- It asks for 4 commits at a time, and looks at them from the newest to the oldest, whatever answer comes first. So it can ask for the texts of 3 commits too many: 3 texts, or 6 when the file got another name, because then it looks under both names. One by one, a question from 10 commits ago took 12 answers of GitLab after each other. Now it takes 5.
- Two threads look at a time, in the order of the page, and all threads together ask for at most 4 texts at once. So the first thread is complete soon. The price: the last of many threads comes later.
- A click goes before the threads. While only the threads ask, 2 of the 6 places are free, so both texts of a file go out at once. When cairn also reads ahead, still reads the list of merge requests, or looks up a thread that the user just opened, all 6 can be taken. Then the click is next: it gets the first place that comes free.
- The threads go before the list of merge requests, which is not on the screen then. The list gets the places that they leave.
- When little is left of what GitLab allows in a minute, the threads wait for the next minute, and a click still goes out. A thread that the user opens is a click: it waits for neither. The list of versions and the list of commits that a thread asks for can be for a click too, so they also go at once.
- When the target branch changed the lines, the thread says that.
- A file with comments on other texts asks for those texts together with its own. So it opens after one wait, and a text that does not come only costs that comment its place.
- cairn never resolves a thread by itself.

### 7. Threads that need the user

An open thread that the user started needs the user when the last answer is of somebody else, or when its lines changed after the last words of the user. For threads on more lines cairn looks this up after the page is open. A pending answer also counts as handled. The order is the order of the files, and then the line.

## Risks / Trade-offs

- [GitLab writes no news for a Comment right after a request for changes] → cairn remembers its own. A Comment in GitLab itself or on another computer is then missed, so the user sees more than needed.
- [A review in GitLab on a page that was open for a long time] → Only the time is known. cairn takes the version of that moment, which can be newer than what was on that screen.
- [A thread on more old lines, where only a line in the middle changed] → cairn does not see it. That only happens when the target branch changed removed lines.
- [GitLab lost the version] → All changes, and the reason.
- [No connection] → Only all changes. The other view comes back with the connection.
- [A picture, or a file that is too large] → cairn says that it changed, and shows all its changes.

## Open Questions

None.
