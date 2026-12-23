## ADDED Requirements

### Requirement: Read a change in the chosen theme
The page SHALL distinguish the path, reason, legend and sheet in all three themes. It SHALL preserve local navigation and explain unavailable content in place.

#### Scenario: Reading at 1440 pixels
- **WHEN** a reviewer opens a spec, then code in split and inline layouts
- **THEN** the change bars have a legend, the diagram and code use the chosen theme, and normal 14 px code with a 20 px line height fits in split view without horizontal scrolling

#### Scenario: Broken diagram
- **WHEN** drawing fails
- **THEN** an error and the source remain on the page

#### Scenario: Binary file
- **WHEN** the file has no text lines
- **THEN** the page offers its sizes and available previews

#### Scenario: Too large
- **WHEN** GitLab omits a large diff
- **THEN** the page offers to compare both versions locally
