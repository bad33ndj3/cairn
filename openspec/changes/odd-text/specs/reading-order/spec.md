# Spec Delta

## ADDED Requirements

### Requirement: A name from outside is only a name
The system SHALL treat the path of a file, a status of GitLab, a file extension and the language of code as plain words, also when such a word has a meaning in JavaScript. A file SHALL have only the marks and the reading place that the user gave it. An unknown status SHALL show in the words of GitLab.

#### Scenario: File with the name of a word of JavaScript
- **WHEN** a merge request changes a file at the top of the repository whose name is also a word of JavaScript
- **THEN** the file opens with its lines, and it is neither viewed nor "Changed since you viewed it"
- **AND** the user can mark it as viewed, and take that back
