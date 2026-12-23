# Spec Delta

## ADDED Requirements

### Requirement: File type icon in the tree
The system SHALL show a small icon for the type of the file on each file row of the file tree, between the number and the name. The type comes only from the file name. The full name goes first, then the extension, and upper and lower case are the same. A folder has no such icon.

#### Scenario: Icons for known types
- **WHEN** the tree shows `worker.go`, `retry.ts`, `list.tsx`, `ci.yml` and `Dockerfile`
- **THEN** their rows show the Go gopher and the icons of TypeScript, React, YAML and Docker

#### Scenario: Full name before extension
- **WHEN** the tree shows `go.mod`, `package-lock.json` and `package.json`
- **THEN** `go.mod` has the Go gopher, `package-lock.json` the icon of a lock file and `package.json` the icon of JSON

#### Scenario: Test files
- **WHEN** the tree shows `retry.test.ts` and `worker_test.go`
- **THEN** `retry.test.ts` has the icon of a TypeScript test
- **AND** `worker_test.go` has the Go gopher, because the icon set has no icon for Go tests

#### Scenario: Unknown type
- **WHEN** a file has no extension, or one that cairn does not know
- **THEN** its row shows one quiet icon of a file

### Requirement: Icons stay in the background
The icon SHALL be decoration. It changes no name, role or key of a row, and it covers nothing the row showed before. Icons SHALL have one size, so the names of the files in a folder start at the same place. They SHALL be readable in every theme, and SHALL come with the app, without a request to another computer.

#### Scenario: Screen reader
- **WHEN** a screen reader reaches a file row with an icon
- **THEN** it reads the same name as before, without the icon

#### Scenario: Names stay aligned
- **WHEN** a folder holds files of several types
- **THEN** all their names start at the same place, also next to a level, open threads or "Pending"

#### Scenario: Readable icons
- **WHEN** the theme is Black, Light or Lavender, and a row is plain, hovered or current
- **THEN** each icon has a clear part with a contrast of at least 3:1 against the row

#### Scenario: No connection
- **WHEN** GitLab does not answer and cairn shows the stored version
- **THEN** every file row still has its icon
