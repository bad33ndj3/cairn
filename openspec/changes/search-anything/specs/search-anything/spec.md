# Spec Delta

## Purpose

Lets a reviewer find and do anything in cairn from one field: an action, a merge request, a changed file, or a word in any changed file.

## ADDED Requirements

### Requirement: Search window
The system SHALL open a window named "Search anything" with Cmd+K, or Ctrl+K on Linux, on every screen.

#### Scenario: Open the window
- **WHEN** the user presses Cmd+K, also while the focus is in a diff or in a comment field
- **THEN** a window with a field named "Search anything" opens and the field has the focus
- **AND** the page behind it does not move

#### Scenario: Open it again
- **WHEN** the window is open and the user presses Cmd+K
- **THEN** the field keeps the focus and its text is selected

#### Scenario: Close the window
- **WHEN** the user presses Escape, or clicks outside the window
- **THEN** the window closes and the focus is back where it was before
- **AND** text that the user typed in a comment field before is still there

#### Scenario: Words stay
- **WHEN** the user opens the window again after closing it
- **THEN** the field shows the words of last time, selected

#### Scenario: Search bar is open
- **WHEN** the Cmd+F bar is open and the user presses Cmd+K
- **THEN** the window opens above it, and the bar stays as it was when the window closes

#### Scenario: Cmd+F in the window
- **WHEN** the window is open and the user presses Cmd+F
- **THEN** the window closes and the Cmd+F bar opens for the page on the screen

### Requirement: Groups of results
The system SHALL show the results in the groups Actions, Merge requests, Files and Text, in this order, and leave out a group without results.

#### Scenario: Empty field
- **WHEN** the field is empty
- **THEN** the window shows the actions and the recent merge requests
- **AND** the files of the open merge request in their reading order

#### Scenario: Words in the field
- **WHEN** the user types words
- **THEN** the groups Actions, Merge requests and Files show only the results that contain all words, in any order, without a difference between upper and lower case
- **AND** within a group, a result where the words stand at the start of a name comes first
- **AND** a merge request with the words in its title or number comes before one that has them only in its project

#### Scenario: No merge request open
- **WHEN** the user is on the start screen
- **THEN** there are no groups Files and Text

### Requirement: Actions
The system SHALL offer the actions of cairn that can be done on the screen now, each with its name and its key.

#### Scenario: Find an action
- **WHEN** the user types "next th"
- **THEN** "Next thread" is a result, with its key `t`

#### Scenario: Do an action
- **WHEN** the user chooses an action
- **THEN** the window closes and cairn does the same as its button or key

#### Scenario: Action that does not fit
- **WHEN** an action cannot be done on this screen, such as "Viewed, next" on the conversation
- **THEN** it is not a result

#### Scenario: Nothing is sent
- **WHEN** the user chooses "Finish review"
- **THEN** the screen to finish the review opens
- **AND** nothing is sent to GitLab until the user sends it there

### Requirement: The app itself
The system SHALL find Settings, every part of it and its choices. It SHALL NOT offer signing out, removing an account, or anything that sends to GitLab.

#### Scenario: Go to Settings
- **WHEN** the user types "settings" and chooses "Settings"
- **THEN** the settings page opens

#### Scenario: Settings from a review
- **WHEN** the user opens Settings while a merge request is open
- **THEN** Settings lies over the review, which takes no keys and offers no actions or files
- **AND** "Back to the review" shows the review as it was, with its place and the text that is not sent
- **AND** "Merge requests" in the band leaves the review, as before

#### Scenario: Signed out in Settings
- **WHEN** the user signs out or removes the account of the open merge request, in Settings over it, also an account that was signed out before
- **THEN** that review closes and Settings stays

#### Scenario: A part of Settings
- **WHEN** the user types the name of a part, or a word such as "font", "dark", "account" or "update", and chooses it
- **THEN** Settings opens and that part has the focus

#### Scenario: A choice at once
- **WHEN** the user chooses a theme, a text size, reading order or file tree, side by side or inline, or "Check for updates"
- **THEN** cairn does the same as its button
- **AND** the choice that is on now is not offered

#### Scenario: Layout in a narrow window
- **WHEN** the window is narrow
- **THEN** side by side and inline are both offered where code is on the screen, and nowhere else
- **AND** choosing one does not change the layout of a wide window, as the button above the file

#### Scenario: Status bar over a review
- **WHEN** Settings lies over a review and the user presses "Refresh" or "Pipeline failed"
- **THEN** Settings goes, and the review shows what the button did

#### Scenario: Switch account
- **WHEN** two or more accounts are signed in, no merge request is open, and the user chooses "Switch to @name"
- **THEN** the list is of that account, as with the name in the band

#### Scenario: Signing out is not offered
- **WHEN** the user types "sign out", "remove" or words about sending
- **THEN** no action does it, and nothing is sent to GitLab

#### Scenario: Empty field without the app
- **WHEN** the field is empty
- **THEN** these choices are not shown, so that the actions, merge requests and files stay in sight
- **AND** the Keys panel stays the same

### Requirement: Merge requests
The system SHALL find the merge requests in the recent list of cairn by title, number and project, and SHALL open the chosen one.

#### Scenario: Find a merge request
- **WHEN** the user types a word of the title, the number such as "!42", or a part of the project
- **THEN** that merge request is a result, with its title, number and project

#### Scenario: Open it
- **WHEN** the user chooses a merge request
- **THEN** cairn opens it as when it is chosen in the recent list

#### Scenario: Pasted link
- **WHEN** the user pastes a link to a merge request
- **THEN** the first result is "Open this merge request"
- **AND** a link that is not to a merge request gives the same message as on the start screen

### Requirement: Files
The system SHALL find the changed files of the open merge request by their path, and SHALL open the chosen one.

#### Scenario: Find a file
- **WHEN** the user types a part of a path, such as "send ts" for `src/send.ts`
- **THEN** that file is a result, with its name, its folder and whether it is viewed

#### Scenario: Open a file
- **WHEN** the user chooses a file
- **THEN** the window closes and that file is on the screen, as when it is chosen in the list of files

### Requirement: Text in all files
The system SHALL find lines of text in all changed files of the version on the screen, with the path and the line number of each.

#### Scenario: Find a line
- **WHEN** the user types words that stand in a changed file
- **THEN** each line with the words, in that order, is a result under the path of its file, as the Cmd+F bar finds them
- **AND** there is no difference between upper and lower case
- **AND** the result shows its line number and the line, with the words highlighted

#### Scenario: Words across lines
- **WHEN** the words stand at the end of one line and the start of the next
- **THEN** they are found, and the result is the first of those lines

#### Scenario: Deleted file
- **WHEN** the words stand in a file that the merge request deletes
- **THEN** the line is a result and says that the file is deleted

#### Scenario: Open at the line
- **WHEN** the user chooses a line of text
- **THEN** the window closes and that file opens with that line on the screen
- **AND** the Cmd+F bar is open with the same words, and that match is the current one

#### Scenario: Words only in the source of a page
- **WHEN** the user chooses a line of a Markdown file whose words are not on the page, such as the address of a link
- **THEN** the block that holds that line is on the screen
- **AND** the Cmd+F bar is open with the same words, and says what it finds on the page

#### Scenario: Many matches
- **WHEN** more than 500 lines contain the words
- **THEN** the window shows the first 500, and says how many lines there are in all

#### Scenario: Newer version
- **WHEN** a new commit arrives while the window is open
- **THEN** the results stay those of the version on the screen

### Requirement: Back after a result
The system SHALL offer Back after the user chose a file or a line of text, as after a link.

#### Scenario: Back to the file
- **WHEN** the user reads a file, chooses another file or a line of text in any file, and chooses Back
- **THEN** the file they came from is on the screen, at the same place

#### Scenario: Back more than once
- **WHEN** the user chose one result after another
- **THEN** each Back goes one step back, up to the page where the user started, also when that was the conversation, the commits or the pipelines
- **AND** choosing the file that is already on the screen is not a step

#### Scenario: Back before the line is there
- **WHEN** the user chooses Back while the file of a line of text is still loading
- **THEN** the Cmd+F bar does not open later on the page they went back to

### Requirement: Honest about the result
The system SHALL say "No matches" only when it searched every changed file, and SHALL say which files it did not search.

#### Scenario: Still reading
- **WHEN** cairn has not read all changed files yet
- **THEN** the window shows the results it has, and says how many files it searched, such as "Searched 40 of 52 files"
- **AND** when more results arrive, the chosen result stays the chosen one and stays on the screen

#### Scenario: No matches
- **WHEN** every changed file is searched and none has the words
- **THEN** the window says "No matches"

#### Scenario: File that cannot be searched
- **WHEN** a changed file is not text, or larger than cairn reads, or cannot be read
- **THEN** the window says how many files were not searched, and lists each with the reason

#### Scenario: Loss of connection
- **WHEN** the connection to GitLab is lost while cairn reads the files
- **THEN** the files that cairn has stored are still searched
- **AND** the window says that the other files cannot be read without a connection, and searches them when the connection is back

#### Scenario: Login ended
- **WHEN** GitLab no longer accepts the login while cairn reads the files
- **THEN** the window says so, and asks the user to sign in again, as the rest of cairn does

### Requirement: Reading files only when needed
The system SHALL ask GitLab for the text of a file only for a text search, and only once for each file of a version.

#### Scenario: Open without typing
- **WHEN** the user opens the window and chooses an action or a file
- **THEN** cairn asks GitLab for no file text

#### Scenario: Close while reading
- **WHEN** the user closes the window while cairn still reads files
- **THEN** cairn asks GitLab for no further files for this search

#### Scenario: Read before
- **WHEN** a file of this version was read before, also in an earlier session
- **THEN** cairn searches it without asking GitLab

### Requirement: Keyboard and screen reader
The system SHALL let the user choose and do every result with only the keyboard, and SHALL let a screen reader say the results.

#### Scenario: Choose a result
- **WHEN** the user presses the down or up arrow
- **THEN** the next or previous result becomes the chosen one and is on the screen
- **AND** the focus stays in the field, so the user can type on

#### Scenario: First result
- **WHEN** the results change after a key
- **THEN** the first result is the chosen one, and Enter does it

#### Scenario: Screen reader
- **WHEN** the number of results changes, or the user chooses another result
- **THEN** a screen reader says it when it is done speaking, with the group of the result

### Requirement: Text of others
The system SHALL show titles, paths and lines from a merge request as plain text.

#### Scenario: Markup in a line
- **WHEN** a line or a title contains HTML, Markdown or a link
- **THEN** the window shows those characters as text, and nothing in it can be clicked or run

#### Scenario: Characters that change the direction
- **WHEN** a line contains characters that reverse the direction of the text
- **THEN** they change only that line, and not the line number, the path or the rest of the window

### Requirement: Speed
The system SHALL keep typing in the window smooth.

#### Scenario: Actions, merge requests and files
- **WHEN** the user types in the window
- **THEN** the actions, merge requests and files are shown within 100 ms after each key

#### Scenario: Large merge request
- **WHEN** the user types in a merge request of 200 changed files and 50,000 lines that cairn has read before
- **THEN** the text results are complete within 300 ms after the last key, also when the user types fast
