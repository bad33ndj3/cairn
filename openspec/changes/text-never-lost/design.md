# Design

## Decisions

### 1. A sent comment is found by the place that GitLab got

cairn keeps the place in the words of GitLab with the text. An unchanged line that the user chose in the old text comes back from GitLab as a line of the new text, so the place that the user chose cannot be compared. In another version GitLab moves the lines. Then the file, the words and the number of the note have to do.
