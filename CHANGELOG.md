# Changelog

## Unreleased

### Added
- A launch film, drawn and scored in code.
- `ox version`.
- One conversation per GitHub pull request, however long it stays open.

### Fixed
- `/ox` comments written while ox was off are picked up when it starts.
- `.env` is read without a flag, and blank settings count as unset.
- Code blocks reach chat apps exactly as written.
- A port already in use is explained instead of ending in a stack trace.

### Security
- The dashboard refuses requests that weren't addressed to localhost, and can't
  be shown inside another site.
