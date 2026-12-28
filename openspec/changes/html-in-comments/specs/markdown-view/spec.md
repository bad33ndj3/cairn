# Spec Delta

## ADDED Requirements

### Requirement: HTML in a description or a comment
The system SHALL lay out the HTML of a fixed list of tags in a description and a comment, with Markdown between the tags. Any other tag, a tag with an attribute that is not on the list and a tag without its partner SHALL stay as text. A `details` without an end tag SHALL go on to the end of what it stands in. A link and a picture SHALL follow the same rules as those of Markdown.

#### Scenario: Comment of a review bot
- **WHEN** a comment has a `details` with a `summary`, small text, and an end tag that is broken
- **THEN** the part is folded, and a click, Enter or Space opens it
- **AND** the part goes on to the end of the comment, with the broken tag as text in it

#### Scenario: Table of a bot
- **WHEN** a comment has a table, a link and a picture in HTML
- **THEN** they look like those of Markdown, and the picture is loaded only after a click

#### Scenario: Words in a folded part
- **WHEN** the find bar goes to a word in a folded part, also in a thread that is not drawn yet or in a second `summary`
- **THEN** the part opens and the word is on the screen

#### Scenario: Hostile HTML
- **WHEN** a description or a comment has a script, an attribute with a script, an address that is not safe, a style, a frame, a form, or very many tags
- **THEN** nothing of it runs, and cairn asks no website
- **AND** the page has only elements and attributes of the list, and the rest is text

#### Scenario: Script in a comment
- **WHEN** a description or a comment has a complete `script` on lines of its own, in a plain sentence or in a `details`
- **THEN** nothing of it is on the page, in the find bar or in a copy
- **AND** without an end tag, in a block of code or between backticks it shows as it was written

#### Scenario: Words around a script or a comment
- **WHEN** a script has another shape, or stands beside something that only GitLab reads, such as mathematics or front matter
- **THEN** the script shows as text
- **AND** no words of a script are gone that GitLab shows
- **AND** an HTML comment shows as text where cairn knows that GitLab can take it for words
- **AND** an HTML comment stays hidden in two places where GitLab can show it: in a footnote with a `style` or a tag like it further on, and in front matter that ends with another sign than it starts with

#### Scenario: Style in a comment
- **WHEN** a description or a comment has a `style`
- **THEN** the tag and the words in it are text

#### Scenario: Blocks in small text
- **WHEN** a `sub` or a `sup` has a paragraph or a list in it
- **THEN** each line has its own room

### Requirement: HTML in a file
The system SHALL show every tag in a Markdown file as text, also a script.

#### Scenario: HTML in a file
- **WHEN** a Markdown file has HTML, and the merge request changes the file or not
- **THEN** the page shows its tags as text, and nothing is folded
