# Spec Delta

## MODIFIED Requirements

### Requirement: Never more than GitLab allows
The system SHALL send at most 6 requests at once for each account, SHALL follow the limits that GitLab sends, and SHALL say so when it must wait.

#### Scenario: Too many requests while reading ahead
- **WHEN** GitLab answers with "too many requests"
- **THEN** cairn stops reading ahead, and nothing goes out before the time that GitLab gives

#### Scenario: Question too heavy
- **WHEN** GitLab refuses the question for the list, or gives only a part of the answer
- **THEN** cairn asks smaller, and then one by one
- **AND** it never shows a part as the whole list

#### Scenario: Files of a text search
- **WHEN** a text search needs the text of many changed files
- **THEN** cairn asks GitLab for up to 100 files with one question
- **AND** a file that is not in the answer, or whose text is not the file byte for byte, is asked alone

#### Scenario: Question for files refused
- **WHEN** GitLab does not answer the question for many files
- **THEN** cairn asks file by file, and does not ask that question again
