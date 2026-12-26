# Spec Delta

## ADDED Requirements

### Requirement: Large file in the repository
The system SHALL stop reading a file at 10 MB. It SHALL stop at 2 MB for Markdown, and for a text that the merge request does not change.

#### Scenario: Picture larger than the limit
- **WHEN** a text shows a picture of the repository that is larger than 10 MB
- **THEN** cairn stops reading it at the limit, and the page says that the picture is too large

#### Scenario: Text larger than the limit
- **WHEN** the user opens a text larger than 2 MB that the merge request does not change, or a search comes to it
- **THEN** cairn stops reading it at the limit, and says what it said before

#### Scenario: Changed text
- **WHEN** the user opens a changed file of code of 3 MB
- **THEN** it shows as every other one, and the user can write on its lines

#### Scenario: Changed text larger than the limit
- **WHEN** the user opens a changed file above its limit
- **THEN** the page says that it is larger than cairn reads, and that GitLab can show it
- **AND** the page has the changed lines that GitLab gives, with the card about hidden characters, and all comments on the file
- **AND** a text that is not sent is there, can be sent, and the page says that it is kept

#### Scenario: Current spec larger than the limit
- **WHEN** the spec on the target branch is larger than 2 MB
- **THEN** cairn stops reading it at the limit, shows the changed spec, and says why nothing is compared

#### Scenario: File too large to compare
- **WHEN** a file larger than its limit was viewed or reviewed, and the author pushed
- **THEN** it counts as changed, and the other files are compared as before

#### Scenario: File of exactly the limit
- **WHEN** a picture or a text is as large as its limit
- **THEN** it shows as every other one
