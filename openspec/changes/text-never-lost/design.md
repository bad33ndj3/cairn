# Design

## Decisions

### 1. A sent comment is found by the place that GitLab got

cairn keeps the place in the words of GitLab with the text. An unchanged line that the user chose in the old text comes back from GitLab as a line of the new text, so the place that the user chose cannot be compared. In another version GitLab moves the lines. Then the file, the words and the number of the note have to do.

### 2. Head and base name a version

GitLab makes a new version when the merge request goes to another target branch. The head commit stays the same then, and the base commit and the changes are others. So every message from the screens that is about a version has both. With the same head and base the changes are the same, so the start commit does not matter.
