# Spec Delta

## ADDED Requirements

### Requirement: Only what was on the screen counts as viewed
The system SHALL NOT mark a file as viewed from the page that says that nothing changed in it since the review.

#### Scenario: Viewed on a page without news
- **WHEN** the page says that nothing changed in this file since the review, and the user presses the key for viewed
- **THEN** the next changed file opens, and no file is marked as viewed
- **AND** "Next changed file" is the only filled button of the page
