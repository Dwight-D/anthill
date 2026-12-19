---
name: release-plugin
description: Release the anthill-claude Claude Code plugin - bump version,
  cut the changelog, validate, test, commit, tag, push, and tell the user how
  to update their install. Use when the user asks to release, publish, or cut
  a new version of the plugin, or when pushed plugin changes are not showing
  up in an installed copy. Never release on your own initiative.
---

# release-plugin (project skill — anthill-claude plugin)

This is a project-specific skill of the parent workspace, not part of the
Anthill framework's general tier. It releases `anthill-claude/` (its own git
repo, remote `Dwight-D/anthill-claude`), which doubles as its own plugin
marketplace (`.claude-plugin/marketplace.json`, `source: ./`).

## Why a version bump is the release

Claude Code updates an installed plugin only when `version` in
`.claude-plugin/plugin.json` changes. Commits pushed to `main` without a bump
never reach installed copies. A release is therefore: bump, changelog, push.

## Procedure

Work in `anthill-claude/`.

1. **Scope.** Read `CHANGELOG.md`. The `## Unreleased` section is what ships;
   none means nothing to release — confirm with the user. Pick the next
   semantic version (additive features → minor, fixes only → patch) or use
   the version the user gave.
2. **Preflight.** On `main`, clean tree, not behind origin
   (`git fetch && git status -sb`), tag `vX.Y.Z` free (`git tag -l`).
3. **Bump.** Set `version` in `.claude-plugin/plugin.json`; rename
   `## Unreleased` to `## X.Y.Z` in `CHANGELOG.md`. If the description in
   `plugin.json` / `marketplace.json` lists features, update both together.
4. **Verify.** All must pass:
   - `claude plugin validate .` (warnings about icon/name are pre-existing)
   - `node --test tests/`
   - `claude plugin test .`
5. **Ship.**
   ```
   git add .claude-plugin/plugin.json CHANGELOG.md
   git commit -m "Release X.Y.Z"
   git tag vX.Y.Z
   git push origin main vX.Y.Z
   ```
   On push rejection: fetch + rebase, retry. Never force-push.
6. **Report** the pushed commit and tag, then tell the user to update their
   install in a Claude Code session and restart it:
   ```
   /plugin marketplace update anthill-claude
   /plugin update anthill-claude@anthill-claude
   ```
   Installed version is visible in `~/.claude/plugins/installed_plugins.json`.

## Notes

- Every commit on `main` must leave the plugin loadable (`validate` passes);
  release only from `main`.
- Unmerged feature branches (e.g. `now-pane`) do not ship — merge first.
