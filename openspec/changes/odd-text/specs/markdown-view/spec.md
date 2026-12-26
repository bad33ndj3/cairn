# Spec Delta

## ADDED Requirements

### Requirement: What GitLab hides
The system SHALL show every word of the source on the page of a changed Markdown file. Text that GitLab does not show SHALL be muted, at its own place, after the words "Hidden in GitLab". The page of a file that is not changed, a description and a comment SHALL show the same words as GitLab.

#### Scenario: Comment in a changed file
- **WHEN** a changed file has an HTML comment in a sentence, a heading, a list, a table or a quote, or as a block of its own
- **THEN** the page shows the whole comment at that place, muted, after "Hidden in GitLab"
- **AND** it does so in a new file, and when only other text of the file changed

#### Scenario: Words between two comments
- **WHEN** a line has two comments with words between them
- **THEN** the words are on the page, in a file and in a description

#### Scenario: Comment that never ends
- **WHEN** a comment in a file or a description is never closed
- **THEN** its text is on the page as it was written

#### Scenario: Old and new words with a comment
- **WHEN** the visible words and a comment of the same block changed, and the user shows the old text
- **THEN** the old and the new words of both are there

#### Scenario: Comment on hidden text
- **WHEN** the user wants to comment on a block that GitLab hides
- **THEN** cairn says to comment on the text beside it
