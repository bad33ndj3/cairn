# Spec Delta

## Purpose

Lets a user comment on a pull request and finish a review on GitHub with the promises that cairn makes for GitLab: nothing goes out without a click, nothing gets lost, nothing goes out twice, and nothing goes out under the wrong name.

## ADDED Requirements

### Requirement: Comment on a pull request
The system SHALL let the user comment on a line, on several lines, on a whole file, and in general, on the version that is on the screen. It SHALL send a comment by itself only after a click on "Send now".

#### Scenario: Several lines
- **WHEN** the user selects lines 4 to 9 of the new text and sends a comment
- **THEN** GitHub has one thread on lines 4 to 9 of that file, on the commit that was on the screen

#### Scenario: Line that GitHub does not take
- **WHEN** the user comments on a line that is too far from any change
- **THEN** the system says before sending that GitHub takes no comment on this line, and offers to put it on the whole file with the lines and their text named
- **AND** the words stay in the field

#### Scenario: File that did not change
- **WHEN** the user reads a file that is not part of the pull request
- **THEN** the field for a comment is not offered there, as for GitLab

#### Scenario: Answer in a thread
- **WHEN** the user answers in a thread
- **THEN** the answer stands in that thread on GitHub

#### Scenario: Resolve
- **WHEN** the user may resolve a thread and does so
- **THEN** GitHub shows it as resolved, and nothing else is sent

#### Scenario: Project where cairn was not added
- **WHEN** the user opens a public pull request in a place that did not add cairn
- **THEN** the system says before the user writes that cairn can only read here, and offers "Add repositories on GitHub" and "Open on GitHub"
- **AND** when GitHub refuses a text for this reason after all, the words stay, with the same two offers

### Requirement: Pending comments stay here
Comments that the user adds to the review SHALL stay on this computer until the user sends the review. cairn SHALL send all of them together.

#### Scenario: Add to the review
- **WHEN** the user adds three comments to the review
- **THEN** GitHub got no request that writes, and the status bar says "3 pending comments, kept on this computer"

#### Scenario: Send one while others wait
- **WHEN** three comments wait and the user sends a fourth with "Send now"
- **THEN** GitHub has the fourth, and the three still wait here

#### Scenario: Comment on an older version
- **WHEN** a pending comment belongs to another version than the one on the screen
- **THEN** "Finish review" shows it apart, says that its lines are of an older version, and offers to put it on the whole file with the lines and their text named
- **AND** it is not sent on lines that the user did not choose

### Requirement: A review goes out as a whole
The system SHALL send the summary, the pending comments and the decision as one review. Other people SHALL see all of it at once, or nothing.

#### Scenario: Send a review
- **WHEN** the user has a comment on a line, one on a whole file, an answer and a summary, and sends "Request changes"
- **THEN** GitHub has one review with all four, on the commit that was on the screen, and nothing waits here anymore

#### Scenario: One comment refused
- **WHEN** GitHub refuses one of the comments
- **THEN** other people see nothing yet
- **AND** the system names the comment and lets the user put it on the whole file, send the rest without it, or go back

#### Scenario: Pending comments changed
- **WHEN** the list of pending comments is not the one that the user saw when they clicked
- **THEN** nothing goes out, and the system asks to look again

#### Scenario: Summary that GitHub asks for
- **WHEN** GitHub wants a summary with the chosen decision and there is none
- **THEN** the system says so before sending, and puts the cursor in the summary

#### Scenario: Own pull request
- **WHEN** the user finishes a review of their own pull request
- **THEN** only Comment can be chosen, and the system says that GitHub does not let authors approve or request changes

#### Scenario: Name beside the button
- **WHEN** there are two or more accounts
- **THEN** the dialog and the button name the account that sends, and GitHub gets the review from that account

### Requirement: Approve what was read
The system SHALL look for a newer version right before it sends an approval, and SHALL NOT send it when there is one. It SHALL send the approval for the commit that the user read. It SHALL look again after that, because GitHub does not promise to refuse an approval when a push comes in between.

#### Scenario: Newer version before sending
- **WHEN** the author pushed after the user opened #12, and the user approves
- **THEN** nothing goes out, and the system says that there is a version that the user did not read

#### Scenario: Push at the same moment
- **WHEN** a push arrives between the look and the approval
- **THEN** the approval belongs to the commit that the user read
- **AND** the system says at once: "There was a push while you approved. You approved the version before it.", and offers what is new and Request changes

#### Scenario: Approval cannot be taken back
- **WHEN** the user chooses Approve in "Finish review"
- **THEN** the dialog says that GitHub keeps an approval, and that cairn cannot take it back

### Requirement: Lost answers
When an answer of GitHub does not arrive, the system SHALL look what GitHub has before it sends anything again. It SHALL NOT send a text twice, and SHALL NOT remove a text here before it knows that GitHub has it.

#### Scenario: The review arrived
- **WHEN** GitHub placed the review and the answer got lost
- **THEN** cairn finds the review, says that it is sent, and nothing waits here

#### Scenario: The review did not arrive
- **WHEN** the connection stops before other people can see the review
- **THEN** the system says that nothing is visible for others, all texts are still here, and trying again makes one review

#### Scenario: cairn cannot look
- **WHEN** the answer got lost and GitHub does not answer the question either
- **THEN** the system says that the review may have arrived, and looks first at the next try, also after a restart

#### Scenario: cairn stops while sending
- **WHEN** cairn stops at any moment while it sends a review
- **THEN** after the next start all texts are here or on GitHub, and none is in both as something that still waits

#### Scenario: One comment
- **WHEN** the answer to "Send now" gets lost
- **THEN** cairn finds the comment by its author, its place and its words before it sends it again

### Requirement: Review that was started on github.com
GitHub keeps one review that is not sent for each person and pull request. The system SHALL NOT send, change or delete one that cairn did not make.

#### Scenario: There is one already
- **WHEN** the user started a review on github.com, did not send it, and sends something from cairn
- **THEN** nothing goes out, all words stay here, and the system says "You have a review on GitHub that is not sent. Send or delete it there first.", with "Open on GitHub"

#### Scenario: Started while cairn is open
- **WHEN** that review appears after cairn looked
- **THEN** GitHub refuses the one of cairn, and the user sees the same message

#### Scenario: One that cairn left behind
- **WHEN** cairn stopped while it was making a review that nobody else can see
- **THEN** the next try removes that one and makes a new one, and the user has to do nothing
