# Spec Delta

## Purpose

Makes changed Markdown files pleasant to read as a rendered page, while the changes stay easy to find.

## ADDED Requirements

### Requirement: Rendered page
The system SHALL show a changed Markdown file as a rendered page with the new text.

#### Scenario: Deleted file
- **WHEN** the entire Markdown file was deleted
- **THEN** the previous text is shown once with a clear deleted label and no per-block bars

#### Scenario: Common Markdown
- **WHEN** the file contains headings, nested lists, task lists, tables, quotes, links and code blocks
- **THEN** each of these is rendered, and code blocks have syntax colors

#### Scenario: Wide table or code block
- **WHEN** a table or code block is wider than the page
- **THEN** only that block scrolls sideways

#### Scenario: Image from the repository
- **WHEN** the file shows an image with a path in the repository
- **THEN** the image of the same commit is shown

#### Scenario: Image from the internet
- **WHEN** the file shows an image from another host
- **THEN** the image is not loaded until the user asks for it

#### Scenario: Front matter
- **WHEN** the file starts with front matter
- **THEN** it is shown as a small table above the text

#### Scenario: Mermaid diagram
- **WHEN** the file contains a Mermaid code block
- **THEN** the diagram is drawn in the colors of the theme

#### Scenario: Broken diagram
- **WHEN** a Mermaid block has an error
- **THEN** the source of the diagram and the error are shown, and the rest of the page still works

#### Scenario: Unsafe content
- **WHEN** the file contains scripts or other active HTML
- **THEN** that content is not executed

### Requirement: Changes in the margin
The system SHALL mark every new, changed and removed block with a bar in the margin. The text itself stays clean.

#### Scenario: Read the old text
- **WHEN** the user clicks the bar of a changed block
- **THEN** the old and the new words are shown in that block

#### Scenario: Read all old text
- **WHEN** the user chooses "Show old text"
- **THEN** the old and the new words are shown in every changed block

#### Scenario: Removed block
- **WHEN** a block was removed
- **THEN** a small mark is shown in its place, and a click shows the removed text

#### Scenario: Not only color
- **WHEN** a block is marked as new, changed or removed
- **THEN** a legend and the text for a screen reader name the kind of change

#### Scenario: New file
- **WHEN** the whole file is new and there is nothing to compare it with
- **THEN** the system says so once and shows no bars

### Requirement: Compare an OpenSpec change
The system SHALL compare the requirements in a spec file of an OpenSpec change with the current spec in `openspec/specs/` on the target branch. It matches requirements by name.

#### Scenario: Modified requirement
- **WHEN** a requirement under MODIFIED exists in the current spec
- **THEN** only the words that differ from the current spec are marked as changed

#### Scenario: Removed requirement
- **WHEN** a requirement is listed under REMOVED
- **THEN** its name is marked as removed, and a click shows the current text

#### Scenario: Renamed requirement
- **WHEN** a requirement is listed under RENAMED
- **THEN** the old and the new name are shown, and its text is compared under the old name

#### Scenario: Added requirement
- **WHEN** a requirement is listed under ADDED
- **THEN** it is marked as new

#### Scenario: What it is compared with
- **WHEN** a spec file of a change is shown
- **THEN** the system names the file it is compared with

#### Scenario: No current spec
- **WHEN** a requirement under MODIFIED or REMOVED is not in the current spec
- **THEN** the system shows its text and says that the current requirement was not found

#### Scenario: Direct edit of a current spec
- **WHEN** the merge request changes a file in `openspec/specs/` itself
- **THEN** that file is compared with its previous version, like any other Markdown file

### Requirement: Comments beside the text
The system SHALL show existing comment threads in the margin, connected to the block they belong to.

#### Scenario: Several threads at one block
- **WHEN** a block has more than one thread
- **THEN** every thread is shown beside that block, oldest first, each with its own state

#### Scenario: Thread on several blocks
- **WHEN** the lines of a thread cover more than one block
- **THEN** the thread is connected to all those blocks and is shown once

#### Scenario: Narrow window
- **WHEN** the window is too narrow for a margin
- **THEN** the threads are shown below their block

#### Scenario: Resolved thread
- **WHEN** a thread is resolved
- **THEN** it is shown as one line, and the user can open it

### Requirement: Follow paths
The system SHALL make links and file paths between backticks clickable when the file exists in the repository.

#### Scenario: Path between backticks
- **WHEN** the user clicks `docs/CONVENTIONS.md` in the text
- **THEN** that file opens in cairn, also when the merge request does not change it

#### Scenario: File that is not changed
- **WHEN** a file opens that the merge request does not change
- **THEN** the system says that it is not changed, shows no bars and does not count it as a file to view

#### Scenario: Link to a website
- **WHEN** the user clicks a link to a website
- **THEN** it opens in the browser, not in cairn

#### Scenario: Go back
- **WHEN** the user followed a path and chooses back
- **THEN** the previous file opens at the same position
