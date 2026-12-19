# Autonomy contract config

The project-specific inputs to the autonomy contract for the Anthill project
(framework + CLI). The portable contract — the safety invariants still bind,
work on a branch, log-and-continue vs. stop-and-ask, and the expected
permission mode — lives in the `autonomous` skill and is identical across
installations. What is specific to this project is the concrete list of
routine actions below and where routine decisions are logged. The `autonomous`
skill loads this file on invocation.

## Proceed freely (do not ask permission)

In `anthill-cli/` and the root `assets.go`:
- Create/edit/delete Go source, tests, fixtures, tooling, and dev-docs
  (everything except the files reserved by CLAUDE.md's config-file ownership).
- Run the Go toolchain at the repository root with named targets
  (`go build . ./anthill-cli/...`, `go test -count=1 . ./anthill-cli/...`,
  `go vet . ./anthill-cli/...`), `gofmt`, `go run ./anthill-cli/cmd/anthill
  --root <scratch dir>`, and the project's own scripts.
- Build the CLI binary and run it against fixtures/scratch data.
- Add/update Go module dependencies (`go get`, `go mod tidy`) when the task
  clearly needs them.

In `anthill-fw/` and `anthill-claude/`:
- Edit skills (`anthill-claude/skills/`), the template
  (`anthill-fw/template/`), and docs as upstream framework maintenance — here
  the skills are canonical source, not a consumer copy.
- Run `anthill` read-only verbs against scratch scaffolds for verification
  (`scaffold --dry-run`, `doctor`, `validate`, `version`).

Anywhere in the repository:
- git: path-scoped add, commit, push — to `main` directly, or to a work
  branch for bigger changes (merging a branch is ask-first unless already
  instructed).
- Read anything in the repository (rails block the exceptions).

## Decisions log

- **Path:** `.anthill/decisions.md` — the routine-choice log. When a
  non-blocking question comes up mid-task, the worker records the choice here
  as one line and continues, surfacing the log at the end of the task.
