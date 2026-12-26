# Spec Delta

## ADDED Requirements

### Requirement: Install with an agent
The guide for agents SHALL download the install script to a new folder that only the user can write in.

#### Scenario: Download the script
- **WHEN** an agent follows the guide
- **THEN** the script is in a new folder of the user, and the agent runs the file that it read
