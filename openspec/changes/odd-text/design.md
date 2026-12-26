# Design

## Decisions

### 1. A changed file shows every word, a description shows what GitLab shows

A reviewer approves the source, so a changed file shows its whole source. `read-merge-request` hides HTML comments everywhere, as GitLab does. That stays so for a description, for a comment and for a file that is not changed.

The text that GitLab hides is: an HTML comment, the address of a link that stands on its own, the words after the language of code, a language that has no colours, and a comment in a diagram. Raw HTML, with its attributes, already shows as text. The words that GitLab shows on hover, such as the title of a link, cairn shows on hover too.

A comment on a hidden part has no place, because its block belongs to the text around it. cairn says that, instead of doing nothing.

### 2. Where a comment ends

[CommonMark](https://spec.commonmark.org/0.31.2/#html-blocks) starts a block of HTML at a line with `<!--`, and ends it at the end of the line with `-->`. So one block can have words between two comments. GitLab [lets raw HTML through](https://gitlab.com/gitlab-org/gitlab/-/blob/v18.0.0-ee/lib/banzai/filter/markdown_engines/glfm_markdown.rb) and takes only the comments out, so it shows those words. cairn hides a block only when it is nothing but comments. It shows any other block as it was written.

Browsers and CommonMark do not agree about every end of a comment. Where they differ, and where a comment never ends, cairn shows the text. Showing too much costs a line. Hiding too much costs a review.
