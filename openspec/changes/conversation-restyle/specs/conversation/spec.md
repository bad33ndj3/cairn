# Spec Delta

## Purpose

The conversation tab of a merge request: the description to read, the talk about it, whether it can be merged, and finishing the review.

## ADDED Requirements

### Requirement: Description as a page
The system SHALL show the description as a page to read, with who opened the merge request and when, at reading size and at most 76 characters wide. Beside it the system SHALL show where to start in the reading order, warnings about that order, and the Checks card. The files themselves are only in the Files tab. Text from the description is shown as text and never acted on.

#### Scenario: The description as a page
- **WHEN** the user opens a merge request with a description with headings, a thread in a file, a general thread and a pending comment
- **THEN** the description shows with "Sam opened this" and its headings, without a card around it
- **AND** the threads and comments sit on cards, the pending comment has the label "Pending"
- **AND** beside the text stand how far the user is, the button "Start with 1." or "Continue at", and the Checks card
- **AND** there is no list or tree of files on the page
- **AND** nothing is written to GitLab other than the pending comment

#### Scenario: Wide text in the description
- **WHEN** the description or a comment has code or a table that is wider than the column
- **THEN** the text stays in its column and never runs under the reading order or the Checks card
- **AND** only that code or that table scrolls sideways

### Requirement: Pictures of people
The system SHALL show the picture that somebody uploaded to gitlab.com where the first letter of the name stands. The letter SHALL show at once, and stay when there is no picture. The system SHALL ask no other host than gitlab.com, SHALL send no login with that request, and SHALL let nothing else wait for it.

#### Scenario: Pictures of people
- **WHEN** the user opens a merge request with people who have a picture on GitLab
- **THEN** their letters show at once, and the pictures take their place without moving anything
- **AND** cairn asks once for each person, however many comments they wrote

#### Scenario: No picture to show
- **WHEN** somebody has a picture on another host such as Gravatar, or the picture does not load, is too large, or is no PNG, JPEG, GIF or WebP
- **THEN** the letter stays, and no request goes to another host

#### Scenario: Pictures without internet
- **WHEN** the user starts cairn again without a connection and opens a stored merge request
- **THEN** the pictures that were there before show again

#### Scenario: Pictures seen today
- **WHEN** the user opens the merge request again on the same day
- **THEN** cairn asks for no picture again

#### Scenario: Pictures after signing out
- **WHEN** the user signs out
- **THEN** all pictures are gone from this computer

### Requirement: Checks card
The system SHALL show in the Checks card whether an open merge request can be merged. When it cannot, it SHALL give one reason, the first in this order: pipeline failed, conflict, behind the target branch, waiting for approval, open threads, pipeline running, draft. The card SHALL NOT merge.

#### Scenario: Not mergeable
- **WHEN** GitLab says the merge request is a draft, behind, in conflict, has a running pipeline and misses approvals, and these are solved one by one
- **THEN** the card says "Not ready to merge" with one reason at a time: the conflict, then behind, then waiting for approval, then the running pipeline, then the draft
- **AND** when GitLab says it is mergeable, the card says "Ready to merge" without a reason
- **AND** nothing is written to GitLab
- **AND** a check that passed is in plain letters, and a check that does not pass is bold

#### Scenario: GitLab is still checking
- **WHEN** GitLab has not decided whether it can be merged
- **THEN** the card says "Checking if it can be merged"

#### Scenario: Mergeability changes without a new timestamp

- **WHEN** only the merge status or conflict flag changes
- **THEN** the next background check updates Checks

#### Scenario: Checks after a push

- **WHEN** a newer version is ready while the user reads an older one
- **THEN** Checks and the pipeline in the status bar describe the latest version together

#### Scenario: Merged, closed or an older stored version
- **WHEN** the merge request is merged or closed, or the stored version has no merge facts
- **THEN** there is no Checks card

### Requirement: The checks in the card
Open, the Checks card SHALL list the pipeline, the approvals, the open threads, the branch, and draft when it is one, each with an icon and a word. The card SHALL fold, and folded it SHALL still show the head and the reason.

#### Scenario: The card folds
- **WHEN** the user folds the card
- **THEN** the list of checks hides and the head with its reason stays
- **AND** after the next look it is still folded

### Requirement: Finish review dialog
The system SHALL show Finish review as a dialog in the middle of the window, with a Close button, the pending comments, the summary and the three decisions. When files are not viewed, it SHALL say how many, and the user can still decide.

#### Scenario: Unread files
- **WHEN** the user opens Finish review and 3 of 3 files are not viewed
- **THEN** the dialog warns "3 files not viewed yet"
- **AND** Approve, Request changes and Comment can still be chosen when they are allowed

### Requirement: Comments that were not sent
When GitLab refuses some of the pending comments, the system SHALL remove the sent ones from the pending list and keep the rest pending, with the reason, in the Finish review dialog and in the conversation. Sending again SHALL never make a second copy of a comment that arrived.

#### Scenario: One of several comments not sent
- **WHEN** the user sends three pending comments and GitLab refuses one
- **THEN** the dialog says "1 of 3 comments was not sent", why, and that the others are sent
- **AND** only the refused comment is still in the pending list
- **AND** the conversation shows a card "1 comment was not sent" and the comment is still pending there

#### Scenario: Try again sends no second copy
- **WHEN** GitLab takes the comment again and the user clicks Try again
- **THEN** the comment is sent once, nothing is pending, and the card is gone
- **AND** each of the three comments is in GitLab exactly once

#### Scenario: Connection lost while sending
- **WHEN** GitLab does not answer while the comments are sent
- **THEN** the comments stay pending until cairn has looked what GitLab received
