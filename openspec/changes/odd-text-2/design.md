# Design

## Decisions

### 1. Not known is a line of its own

The Checks card has a line for the approvals and one for the branch. GitLab gives the approvals in a second answer, and checks for conflicts by itself in the background. Until both are there, the line says that it is not known, muted. A line that goes away and comes back would make the card jump.

A conflict that GitLab already named stays red, also when GitLab checks again. The sentence of the Merge dialog comes from the same lines, so it says the same.

### 2. No line of the reading order gets lost

cairn takes the reading order out of the description, because the file list shows it. So a line that the list does not show has to show somewhere else. `entries` in `reading-order.ts` gives every line, and each is a step, a heading that a file uses, or a skipped step with its words. The place is the folded list of skipped steps, which was there already.

A step with a missing file takes its whole group along, so the card of that group shows all its lines. A heading does not count in the numbers, because GitLab does not number it. Only the block that cairn uses leaves the description. A second one, or one for a newer version, stays.

### 3. One click, one website

The button names the website, because that computer sees the address of the user. So cairn does not let the network code go on to another website by itself. It follows a new address on the same website, five times at most. For another website it gives the address back to the screen, and the same button then has the new name. The other way was an error. Then the user could not see a picture that a normal website moved.

The size of a picture has a limit already. cairn now stops reading at that limit, instead of measuring afterwards.
