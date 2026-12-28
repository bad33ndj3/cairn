# Spec Delta

## ADDED Requirements

### Requirement: Certificate of GitLab
The system SHALL refuse a server whose certificate it cannot check, whatever the variables of the terminal say.

#### Scenario: Certificates
- **WHEN** cairn starts with `NODE_TLS_REJECT_UNAUTHORIZED=0`
- **THEN** it still refuses a server with a certificate that nobody signed
