# Design

## Decisions

### 1. A sent comment is found by the place that GitLab got

cairn keeps the place in the words of GitLab with what it sent, apart from the text itself: the user can give the text more lines before the answer is found. A comment that cairn 0.3.2 sent has no place of its own, so there the place of the text has to do. The words that the user typed are kept with it too: when they are the same, the text is done, also with other lines or another quote. An unchanged line that the user chose in the old text comes back from GitLab as a line of the new text, so the place that the user chose cannot be compared. In another version GitLab moves the lines. Then the file, the words and the number of the note have to do.

### 2. Head and base name a version

GitLab makes a new version when the merge request goes to another target branch. The head commit stays the same then, and the base commit and the changes are others. So every message from the screens that is about a version has both. With the same head and base the changes are the same, so the start commit does not matter.

A text that an older cairn stored has no base of its own. The place in the words of GitLab, stored next to it, has one. So nothing in the store changes, and no old row needs a guess.

Threads and texts at old lines still find their row by the head commit only. After another target branch, one can stand at another row of the old text until the next push. The place that goes to GitLab is right, because cairn made it when the user chose the line. The quote is not always right: for a file without a diff, cairn takes it from the screen when the user sends the text, so it can be the text of another line. Parked.

### 3. No approval without the commit

[GitLab from 19.7](https://docs.gitlab.com/api/merge_request_approvals/#approve-merge-request) answers 409 to an approval with `sha` when an earlier version with the same head had other changes, until the next push. It advises to approve without `sha`. cairn does not: a push between the last look and the approval would then be approved unread. The website of GitLab approves without `sha`, so that way is open to the user. cairn tells the two 409s apart by looking which version GitLab has, and not by the words of GitLab.
