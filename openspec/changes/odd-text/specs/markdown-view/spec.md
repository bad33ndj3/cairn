# Spec Delta

## ADDED Requirements

### Requirement: What GitLab hides
The system SHALL show every word and every address of the source on the page of a changed Markdown file. Text that GitLab does not show SHALL be muted, at its own place, after the words "Hidden in GitLab". The address of a link with words, and a title, MAY show on hover, as in GitLab. The page of a file that is not changed, a description and a comment SHALL show the same words as GitLab.

#### Scenario: Comment in a changed file
- **WHEN** a changed file has an HTML comment in a sentence, a heading, a list, a table or a quote, or as a block of its own
- **THEN** the page shows the whole comment at that place, muted, after "Hidden in GitLab"
- **AND** it does so in a new file, and when only other text of the file changed

#### Scenario: Picture that is not loaded
- **WHEN** a changed file has a picture that cairn has not loaded
- **THEN** its description, its address and its title are on the page

#### Scenario: Link without words
- **WHEN** a changed file has a link with nothing between its brackets
- **THEN** its address is on the page, muted, after "Hidden in GitLab"

#### Scenario: Words between two comments
- **WHEN** a line has two comments with words between them
- **THEN** the words are on the page, in a file and in a description

#### Scenario: Comment that never ends
- **WHEN** a comment in a file or a description is never closed
- **THEN** its text is on the page as it was written

#### Scenario: Old and new words with a comment
- **WHEN** the visible words and a comment of the same block changed, and the user shows the old text
- **THEN** the old and the new words of both are there

#### Scenario: Another address
- **WHEN** the address or the title of a link or a picture changed, and the user shows the old text
- **THEN** the old and the new address are there
- **AND** they are not there when only other words of the block changed

#### Scenario: Comment on hidden text
- **WHEN** the user wants to comment on a block that GitLab hides
- **THEN** cairn says to comment on the text beside it

### Requirement: Text that is too much to lay out
The system SHALL lay out Markdown up to 100 levels deep, and SHALL limit the work that grows faster than the length of the text. A part above a limit SHALL show as it was written, with all its words and a line that says why. The rest of the text SHALL be laid out as always, unless the text has thousands of underlined headings, or thousands of quotes or lists beside or inside each other: then all of it shows as it was written. This SHALL hold for a file, a description and a comment.

#### Scenario: Too many levels
- **WHEN** a comment has more than 100 quotes or lists inside each other
- **THEN** that part stands there as it was written, after "This part has too many levels, signs or lines to lay out."
- **AND** the text before and after it is laid out, and the other comments can be read

#### Scenario: Too many signs
- **WHEN** one paragraph of a file has more signs that open bold or slanted text than cairn lays out
- **THEN** that paragraph stands there as it was written
- **AND** the user can comment on it, and on the blocks around it

#### Scenario: Too many quotes or lists
- **WHEN** a text has more separate quotes or lists than cairn lays out
- **THEN** all of it stands there as it was written
- **AND** a mail with 1,000 answers, or a list of 8,000 items, is laid out as always

#### Scenario: Text that cannot be drawn
- **WHEN** something goes wrong while cairn draws a comment, a description or a block of a file
- **THEN** its words stand there after "cairn could not lay out this text."
- **AND** the rest of the page stays

### Requirement: Lines of any length
The time to read the lines of a specification, of the settings above a file and of the user's own comment SHALL grow with their length only. A text of a megabyte SHALL take at most a second.

#### Scenario: Line of a megabyte
- **WHEN** a specification has a heading, or a file has a setting, with very many spaces in it
- **THEN** cairn reads it in at most a second, with the same names and values as in a short line
