# NoGyaan 2.1.2

## Improvements

- Studio opens the same saved session as the MCP tools, including when Claude Desktop starts from a protected Windows directory.
- Studio reports missing or unreadable sessions and uses an available loopback port if the default port is occupied.
- Choosing a shot uses its current pitch ID. Pending alternatives survive a restart, stay out of public state and exports, and are removed once the shot is saved.
- Both PDF export paths use the NoGyaan Director's Treatment branding.
- The README documents Claude Desktop installation and Codex registration. GitHub Actions verifies core workflows and produces a tested bundle for review.

## Compatibility

Existing sessions and the character field remain supported. Re-pitch a shot if its choices were created before this update. For numbered selections, integrations must pass the pitch ID returned by `pitch_shot_concepts` to `compile_sota_prompt`.

Before publishing, install the exact candidate in Claude Desktop and run a new project and an existing session. Register the server in Codex and repeat the check. Use the build artifact and its checksum from the successful CI run.
