# Design

## One text, not a list

Only one text is pinned. A new one takes its place.

- The strip is there to check one rule. Two rules take twice the room from the code, and then the reviewer has to look for the right one again.
- One text needs no list, no order and no choice of which one a key goes to.
- Changing the text costs two keys. A scenario already holds all its WHEN and THEN lines.

If reviewers often change between the same two texts, a list can come later. The stored value then becomes a list.

## What `p` takes

| The user is on | cairn pins |
| --- | --- |
| selected words | the whole sentences with those words |
| more than one chosen block | those blocks |
| a heading, such as a requirement | the heading and its text, up to the next heading |
| any line of a scenario | the whole scenario |
| another paragraph or list item | that block |

Whole sentences, because half a sentence can lose its "not". A whole scenario, because a THEN without its WHEN says little. For one line of a scenario, select its words.

`p` was free, and is the first letter of pin. On a text it pins, and again it unpins. In code there is nothing to pin, so there it goes to the pinned text. `b` goes back, as after a link. The mouse has a button below the comment button, which is only there at the block under the mouse.

Removed text, and text of the current spec that stands between the changes, cannot be pinned. It is not what the new code has to do. More than 2,000 characters is refused.

## Where it stands

The strip is in the bar with the name of the file, and the code starts below that bar. So it never lies on top of code. It shows at most 4 lines and then scrolls, or 3 in a window of 900 pixels or less. Folded, it is one line. When its height changes, the part that already keeps the reading place keeps the line of code at the same height. Only at the very top or the end of a file there is no room to scroll, and then the code moves with the strip.

The strip is not on a page of text. There the pinned blocks have a bar beside them.

## After a push

cairn keeps the words, the lines, the heading and the version. In another version it looks for exactly the same words below the same heading. Spaces and line breaks do not count. An extra sentence in a pinned block, or an extra THEN in a scenario, is a change. If only the heading got another name, a pinned sentence is still the same.

cairn does not ask GitLab for the text. It uses what this computer has: the stored text, or the old text with the diff of the new version. For a new file, the diff holds all of it. This gives four answers:

- The same: the strip shows the text with the new version.
- Changed: the strip says so and does not show the old words. The user can go to the new text or ask for the old one, which then has its version above it.
- Gone: the file is not in the merge request anymore, or it is deleted. A file with another name looks the same as one that is gone.
- Not known: for example after a rebase, when this computer never read the new old text. The strip says so. Opening the file answers it.

## Storage and safety

The pinned text is a part of the reading progress of this merge request: the same table and the same message to the main process, which checks its shape and size. It is never sent. The words come from others, so they are only shown as text, without links, pictures or Markdown.

Nothing here is only for GitLab. The one part that reads a diff is in `src/shared/lines.ts`, with the other code for diffs.

## Where it can mislead

The reviewer can pin the wrong sentence. The strip is an aid to read, not a proof: cairn counts nothing with it and approves nothing.
