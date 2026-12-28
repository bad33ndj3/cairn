# Spec Delta

## ADDED Requirements

### Requirement: A picture from a website
The system SHALL load a picture from a website only after a click on a button with the name of that website, and SHALL ask no other website after that click. It SHALL stop reading a picture that is larger than 10 MB.

#### Scenario: Picture that is at another website
- **WHEN** the user loads a picture, and the website says that it is at another website
- **THEN** cairn asks that other website nothing, and the button now has its name
- **AND** the picture loads after a second click

### Requirement: Hidden text in the old and the removed text
The system SHALL say "Hidden in GitLab" before hidden text in the old and new words of a block too. The find bar SHALL give the same matches in a removed block before and after the user opens it.

#### Scenario: Old and new words with hidden text
- **WHEN** a sentence became a comment, and the user chooses "Show old text"
- **THEN** "Hidden in GitLab" stands before the comment, marked as new

#### Scenario: Address in a removed block
- **WHEN** a removed block has a picture that is not loaded, and the user looks for its address
- **THEN** the find bar has a match, also when the block is folded

### Requirement: Large code block
The system SHALL count no lines in a code block as lists, quotes or headings.

#### Scenario: Large diff in a code block
- **WHEN** a code block has thousands of lines that start with "-", "+" or ">"
- **THEN** it shows as a code block, and the text around it has its layout
