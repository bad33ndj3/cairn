# Spec Delta

## ADDED Requirements

### Requirement: A page that cannot be drawn
When a page cannot be drawn, the system SHALL say so instead of showing an empty window, and SHALL offer the way back to the list. What the user was typing in a comment or a summary SHALL be kept.

#### Scenario: Page that cannot be drawn
- **WHEN** something goes wrong while cairn draws a page, and the user was typing a comment
- **THEN** the window says "cairn could not show this page", with "Back to the list" in focus
- **AND** that button shows the list
- **AND** the merge request then opens on its conversation, with the typed words in their field
