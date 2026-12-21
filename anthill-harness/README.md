# anthill-harness

Context-stack agent harness. Build contract: `HARNESS_SPEC.md`.

Status: scaffold. Usage, setup and demo sections are added with the CLI.

## Claude adapter

`src/providers/claude/` implements the provider seam on the Claude Agent SDK, using the
subscription login (no API key). `ClaudeProvider` takes `ClaudeProviderOptions`
(`tiers`, `cliPath`, `serverName`, `runDir`, `debug`); `bindRunDir(get)` supplies the run
directory handed to tool handlers. `interrupt()` and `close()` abort the run, including a
running `delegate`. See `HARNESS_SPEC.md` §4.2 and §9.

Live tests: `HARNESS_LIVE=1 npm run test:live` (script `scripts/test-live.ts`).
