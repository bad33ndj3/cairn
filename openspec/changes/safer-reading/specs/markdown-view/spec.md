# Spec Delta

## ADDED Requirements

### Requirement: Large file in the repository
The system SHALL stop reading a picture of the repository at 10 MB, and a text that the merge request does not change at 2 MB.

#### Scenario: Picture larger than the limit
- **WHEN** a text shows a picture of the repository that is larger than 10 MB
- **THEN** cairn stops reading it at the limit, and the page says that the picture is too large

#### Scenario: Text larger than the limit
- **WHEN** the user opens a text larger than 2 MB that the merge request does not change, or a search comes to it
- **THEN** cairn stops reading it at the limit, and says what it said before

#### Scenario: File of exactly the limit
- **WHEN** a picture or a text is as large as its limit
- **THEN** it shows as every other one
