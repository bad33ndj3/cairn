# Design

## Decisions

### 1. A sent comment is found by the place that GitLab got

cairn keeps the place in the words of GitLab with what it sent, apart from the text itself: the user can give the text more lines before the answer is found. A comment that cairn 0.3.2 sent has no place of its own, so there the place of the text has to do. The words that the user typed are kept with it too: when they are the same, the text is done, also with other lines or another quote. An unchanged line that the user chose in the old text comes back from GitLab as a line of the new text, so the place that the user chose cannot be compared. In another version GitLab moves the lines. Then the file, the words and the number of the note have to do.

### 2. Head and base name a version

GitLab makes a new version when the merge request goes to another target branch. The head commit stays the same then, and the base commit and the changes are others. So every message from the screens that is about a version has both. With the same head and base the changes are the same, so the start commit does not matter.

A text that an older cairn stored has no base of its own. The place in the words of GitLab, stored next to it, has one. So nothing in the store changes, and no old row needs a guess.

A new line stays the same after another target branch, and an old line does not. So a thread or a text at an old line goes along by comparing the two old texts, in the same way as a new line goes along after a push:

- Its text is still there: it stands at that line, with the number of now.
- Its text is gone or changed, or cairn cannot read one of the two: it has no line. It stands above the file as an outdated thread, or as a text whose lines changed. The card shows the old words when cairn can read them.

This costs one question to GitLab per file and per other target branch, for the old text of before. A text that is on this computer costs none, but that old text goes away when the merge request opens again, so then cairn asks once more. The card in the conversation does not have the file, so it needs both old texts: two questions when the file was never open. With the same head and base, and for new lines, there is no extra question.

A collapsed file, the list of pending comments and a file that is gone do not have the texts, and do not ask for them. There the number has the words "of the version it was written on".

The place that goes to GitLab is the one that cairn made when the user chose the line. For a file without a diff, the quote is a part of the text. It comes from the screen when the lines are on it. Otherwise main reads it from the version that the text belongs to. When that does not work, nothing is sent and the words stay. The same goes for a new line that a push moved.

What stays as it was:

- A thread that cairn 0.3.2 stored has no base. Until the next read of GitLab, the head commit has to do.
- After a push, an old line that GitLab did not move has no line, also when its text is still there.
- The marker of cairn on a whole file does not name its side. When the words of its quote also stand in the new text at that number, it stands there.

### 3. No approval without the commit

[GitLab from 19.7](https://docs.gitlab.com/api/merge_request_approvals/#approve-merge-request) answers 409 to an approval with `sha` when an earlier version with the same head had other changes, until the next push. It advises to approve without `sha`. cairn does not: a push between the last look and the approval would then be approved unread. The website of GitLab approves without `sha`, so that way is open to the user. cairn tells the two 409s apart by looking which version GitLab has, and not by the words of GitLab.
