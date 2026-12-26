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

### 4. The same words, with and without the old text

"Show old text" compares the words of two versions, so it has only words and no layout. `plainText` puts a sign before what GitLab hides, and the screen draws the label at that sign. The sign takes part in the comparison. So a sentence that becomes a comment shows as a change of the label. The sign is one that Markdown cannot have, and `clean` in `blocks.ts` replaces it in every text. When the words of a block are the same and only its Markdown changed, the block shows as it was written, without a label.

A folded removed block is not on the page, so the find bar reads its words from the tree. Those words now include the addresses that the open block shows.

The limits for lists, quotes and headings count lines, before the text has a tree. They now skip the lines of a code block that starts and ends beyond doubt. In doubt every line counts, as before, so the limit still protects.

### 5. A dialog, because there is no window

Every screen reads from the store, so without it there is nothing to show. A dialog of the system needs no store and no page. It is the only one in cairn. Return and Escape choose Quit, which changes nothing.

`store.ts` knows which errors mean a damaged file. Only then the user can start with a new one. SQLite gives the same errors for a file that a newer version made, so the dialog names both. A file that is in use, a full disk or no access can pass, so there the button says "Try again".

The damaged file goes to a new folder, `damaged-1`, `damaged-2` and so on, with the file beside it that holds the last changes. SQLite writes that second file into the database when the last reader closes. In a damaged database that could write over what a repair needs. So after a failure `store.ts` closes its own connection while a reader is still there.

After a computer that stopped at once, the last texts are only in that second file, `cairn.db-wal`. SQLite does not use it when `cairn.db` is missing or empty, or when its own start is damaged. It gives no error, and writes over it. So `store.ts` looks at both files before SQLite opens them, and calls those three damaged. The user can cause the first one, by moving only the file that Finder shows. So the dialog says to keep the files together, and shows the second file when the first is gone.

For the start of the second file, cairn looks only at its first number, and only when there is something after the first 32 bytes. SQLite puts those 32 bytes on the disk before the texts, so a normal stop does not leave that state. **Known limit:** cairn does not see other damage in the second file. SQLite uses the changes before that place, skips the rest without an error, and removes the file when cairn closes. When only the second file is damaged, the first one can still have all older texts. After "Start with a new file" they are together in the `damaged` folder.

This is about the file that cairn opens at the start. Another account whose file does not open gives an error in its own screens, as before. So does a damaged part that SQLite only finds later, when it reads it.

### 6. Hidden characters get a card, not a mark in the line

A line can have characters that show nothing, or that turn the order of the text around. Then a reader and a computer read something else. `unseen.ts` finds them with a list that Unicode keeps itself, so cairn has no list of its own that gets old. It adds the characters that end a line for JavaScript or a terminal, but not for Git: U+2028, U+2029, and a carriage return in the middle of a line.

That list also has characters that belong in normal text: in an emoji, in Persian or Hindi, or as a place to end a line in Thai. Those give no card, because a card that is often there gets no attention. The rule is where they may stand, and not where they may not. A joiner stands beside a letter of a script that joins, or between two emoji. So a joiner alone in a string, or after the last letter of a name, gives the card. In a name in such a script cairn cannot know it, and says nothing.

Only changed lines count, and the name of the file. The lines and the changes are both in the order of the file, so the rule walks through them together once. A file that somebody made for it can have thousands of each. The card stands above the file with a link to each line, ten at most. A mark at the character itself is not there: the rows of code belong to the diff library. The card is not there for the name of a branch, a description or a comment.
