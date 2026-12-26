# Spec Delta

## ADDED Requirements

### Requirement: A picture from a website
The system SHALL load a picture from a website only after a click on a button with the name of that website, and SHALL ask no other website after that click. It SHALL stop reading a picture that is larger than 10 MB.

#### Scenario: Picture that is at another website
- **WHEN** the user loads a picture, and the website says that it is at another website
- **THEN** cairn asks that other website nothing, and the button now has its name
- **AND** the picture loads after a second click
