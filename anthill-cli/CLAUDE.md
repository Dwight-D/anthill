# Anthill CLI — agent instructions

`anthill-cli/` builds the **Anthill CLI** (Go): the command-line tool that owns
the backlog and escalation schemas and the verbs the Anthill harness skills
bind to, plus the install surface (`init`, `skills`, `migrate`, `doctor`,
`bootstrap`, `version`, `validate`, `lock`, `supervise`). It is a component of
the Anthill monorepo (`github.com/Dwight-D/anthill`); the Go module is at the
repository root, and the root `assets.go` embeds the plugin's skills, the
per-project template (`../anthill-fw/template/`) and the plugin manifest into
the binary. No template or skill text is vendored into this directory. The
CLI is distributed via `go install
github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@vX.Y.Z`.

Work here is coordinated by the Anthill installation at the repository root
(`../.anthill/`, workstream `cli`). The root CLAUDE.md carries the always-on
harness invariants; this file adds only component specifics.

## Repo specifics

- **Contracts:** `docs/BACKLOG_V2_SPEC.md` is the backlog schema, lifecycle,
  and verb contract; `docs/CLI_INTERFACE_SPEC.md` §5 is the escalation
  record contract (its backlog sections are superseded);
  `../anthill-fw/CLI_SPEC.md` is the install-surface contract. A
  divergence between CLI behavior and spec is a bug (fix the CLI) or a spec
  change (a `framework` backlog item) — never silently absorbed.
- **Evidence for done:** at the repository root,
  `go build . ./anthill-cli/... && go vet . ./anthill-cli/...` exit 0 and
  `go test -count=1 . ./anthill-cli/...` exit 0 (targets always named, never
  `./...`), plus the item's own `verify`.
- **Schema irreversibles (ask first):** changing the backlog/escalation
  frontmatter schema or the id scheme once items exist — the CLI is the
  schema owner; schema changes are permanent and cross-cutting.
- **Release acts:** pushing the tag `vX.Y.Z` (one tag, one version for CLI
  and plugin) is normal work whenever the user's instruction covers it (a
  release request, a mission ending in a release); use the root `release`
  skill. Committing to `main` is fine; bigger changes go branch-and-merge.
  Force-push, history rewrite, and branch deletion stay ask-first.
