---
name: release
description: Release Anthill (CLI and plugin share one version) - run the
  gates, bump the plugin version, cut the changelog, commit, tag, push,
  install, and verify. Use when the user asks to release, publish, or cut a
  new version, or when an approved mission ends in a release. Never release
  on your own initiative.
---

# release (project skill — Anthill monorepo)

A project-specific skill of this repository, not part of the Anthill
framework's general tier. It drives `tools/release.ps1` from the repository
root. The version lives in `anthill-claude/.claude-plugin/plugin.json`; the
CLI embeds it, so one bump releases both. Claude Code updates an installed
plugin only when that version changes.

## Procedure

1. Read the `## Unreleased` section of `CHANGELOG.md`: it is what ships. No
   entries means nothing to release; confirm with the user. Pick the next
   semantic version (additive features -> minor, fixes only -> patch) or use
   the version the user gave.
2. Rehearse:

   ```
   .\tools\release.ps1 -Version <X.Y.Z> -DryRun
   ```

   It runs preflight (on `main`, clean tree apart from `.anthill/` changes, which are tolerated and never committed, `main == origin/main`, version
   greater than the current one, tag free locally and on origin) and every
   gate (Go build/vet/test; plugin `node --test tests/`, `claude plugin
   validate .`, `claude plugin test .`; marketplace `claude plugin validate .`),
   prints the planned edits, and changes nothing.
3. Release:

   ```
   .\tools\release.ps1 -Version <X.Y.Z>
   ```

   It bumps `plugin.json`, dates the changelog, re-runs the Go tests, commits
   `Release vX.Y.Z`, tags `vX.Y.Z` (annotated), pushes `main` and the tag,
   `go install`s the CLI and checks `anthill version`, then installs the
   public module at `@vX.Y.Z` from a temp directory and checks it too.
4. Report the script's final OK line (or its failure), then give the user the
   update steps it prints: `/plugin marketplace update anthill`,
   `/plugin update anthill@anthill`, restart, and `anthill init` in each
   consumer project.

## Notes

- Never force-push. On a rejected push, fetch and rebase, then re-run.
- Release only from `main`; unmerged branches do not ship.
