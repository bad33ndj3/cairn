# Design

## Decisions

### 1. A changed file shows every word, a description shows what GitLab shows

A reviewer approves the source, so a changed file shows its whole source. `read-merge-request` hides HTML comments everywhere, as GitLab does. That stays so for a description, for a comment and for a file that is not changed.

The text that GitLab hides is: an HTML comment, the address of a link that stands on its own, the address of a link without words, the words after the language of code, a language that has no colours, and a comment in a diagram. Raw HTML, with its attributes, already shows as text. The words that GitLab shows on hover, such as the title of a link, cairn shows on hover too.

GitLab shows a picture itself, and cairn first shows only its description. So until the picture is loaded, its address and title stand beside it. A picture inside the text itself (`data:`) has no address to show.

`src/renderer/render.test.ts` has a list of every kind of part that the parser can give, with each field that holds words or an address. The type check fails when the parser gets a new kind, and the test fails when a field does not reach the page.

"Show old text" compares words. It takes addresses, titles and the language of code along only when they differ between the old and the new block. Otherwise a long address would stand between the words for nothing.

The words "Hidden in GitLab" come from the style, so they are not in a text that the user selects or quotes.

A comment on a hidden part has no place, because its block belongs to the text around it. cairn says that, instead of doing nothing.

### 2. Where a comment ends

[CommonMark](https://spec.commonmark.org/0.31.2/#html-blocks) starts a block of HTML at a line with `<!--`, and ends it at the end of the line with `-->`. So one block can have words between two comments. GitLab [lets raw HTML through](https://gitlab.com/gitlab-org/gitlab/-/blob/v18.0.0-ee/lib/banzai/filter/markdown_engines/glfm_markdown.rb) and takes only the comments out, so it shows those words. cairn hides a block only when it is nothing but comments. It shows any other block as it was written.

Browsers and CommonMark do not agree about every end of a comment. Where they differ, and where a comment never ends, cairn shows the text. Showing too much costs a line. Hiding too much costs a review.

### 3. A limit in the parse, and a net under the drawing

The parser and the drawing go one step deeper for each quote, list and bold text inside another, and a paragraph costs time for each of its signs and lines times its length. The end of a quote or a list costs time for all lines of the text. So `markdown-tree.ts` has four limits, for every text that cairn reads:

- 100 levels. The items of a list count, and so do quotes, bold text and links.
- About half a second for one text: the signs of a paragraph times its length, 50 million in all. A line counts for an eighth of a sign, and a `<` for four. A paragraph below 100,000 does not count, so a long file with normal paragraphs never comes near.
- About a second for headings with a line of `=` or `-` below them: their number times the lines of the text, 30 million in all. That is 3,000 such headings in 10,000 lines. Above it the whole text stays as it was written.
- About one to one and a half seconds for quotes and lists: the number that starts times the lines of the text, 50 million in all. The next item of the same list does not count. That is 5,000 separate quotes in 10,000 lines. Above it the whole text stays as it was written. A mail with 1,000 answers and a list of changes of 800 versions stay below it. The Markdown files of cairn and its packages, almost 400, stay 200 times below it.

For the first two, only the part that is over the limit, a whole list, quote, table or paragraph, becomes text as it was written, with a line that says why. To find it, cairn reads such a text twice, the first time with each line of a sentence as one piece. A text that is nowhere near the limit is read once, as before. The other way was to show the whole text as it was written. In a file that would take the marks away from all other changes.

These limits are for work that grows faster than the length. A very long text can still take seconds: a megabyte of normal list items takes about two, and of very short items or footnotes six to eight. A limit there would take the layout away from long texts that people do write.

The limits stop what we know. For the rest there are two error boundaries: one around each text, and one around the window. The boundary of a text keeps the page. The boundary of the window has one button, which starts the screens again on the list. The merge request that was open then opens on its conversation, and not on the file of last time, because that would most likely fail again.

### 4. What the user was typing

A field sends its words to the main process at each key, and that stores them on this computer (see `write-review`). The boundary of the window therefore has nothing to save. The place in the file is stored at most 0.15 s later, and the screen also stores it when it goes away, so also when the boundary takes it away. When the user opens the merge request again, the field is there with its words. A link in the field of the list, and words to search for, are not kept.

### 5. Patterns that read a line once

The main process reads job logs and specifications for the whole window, so a slow line there stops everything. A pattern is slow when two parts of it can take the same characters, or when it starts again at each character and then does not find its end. So the patterns for a job log, a specification, the settings above a file and the fences of a comment have one way to match each part, and look for an end only when there is one. The colours of a log come from one pass over its codes.

All patterns in `src/` that read text from outside were timed on a megabyte. `tests/rule-load.ts` has the lines that ask the most of them. The other way was a limit on the length of a line. That would cut lines that people do need, such as a long JSON line in a log.

### 6. One way to ask a table for a name from outside

The marks and the reading places are tables with a path as the name, and some words of GitLab have a table too. A plain object also answers to names that nobody put in it. `lookup` in `src/shared/table.ts` gives only what is in the table. All tables that are asked with a path, a commit, a status, a language or an extension from outside use it. The marks are written with `withMarks`, which keeps every name.

The other way was a `Map` for each table. The tables also go through the store and between the processes as plain objects, so that would add a step to each of those places.

Two kinds of tables stay as they are: those with only names of cairn itself, and those whose names always hold a slash or start with a dot, such as the address of a merge request. No word of JavaScript looks like that.
