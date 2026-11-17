---
name: release
description: Release the anthill CLI - bump version, cut the changelog,
  commit, tag, push, install, and verify. Use when the user asks to
  release, publish, or cut a new version of the CLI, or when an approved
  mission ends in a release. Never release on your own initiative.
---

# release (project skill — anthill CLI)

This is a project-specific skill of the parent workspace, not part of the
Anthill framework's general tier. It drives
`anthill-cli/tools/release.ps1`.

## Procedure

1. Pick the next semantic version from `anthill-cli/CHANGELOG.md` — the
   `## Unreleased` section is what ships. No Unreleased section usually
   means there is nothing to release; confirm with the user.
2. If the release should carry new framework prose, re-vendor the
   embedded template first (copy `anthill-fw`'s payload files into
   `anthill-cli/internal/bootstrap/template/`, LF endings, and bump
   `TemplateRef` in `internal/bootstrap/embed.go`). The script only
   *warns* about a stale ref; it does not re-vendor.
3. Run:

   ```
   .\anthill-cli\tools\release.ps1 -Version <X.Y.Z>
   ```

   The script preflights (clean tree, on `main`, not behind origin, tag
   free), runs `go build`/`go test`, bumps
   `internal/version/version.go`, dates the changelog's Unreleased
   section, commits `release: bump version to X.Y.Z`, tags `vX.Y.Z`,
   pushes `main` + tag, `go install`s, and verifies the installed binary
   reports the new version.
4. Report the script's final OK line (or its failure) to the user.

After a release that re-embedded a new template ref, consumer installs
(including this parent one) pick it up via `anthill sync`.
