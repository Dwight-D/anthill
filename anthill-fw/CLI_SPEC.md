# `anthill` — bootstrapping CLI specification

The companion CLI for the Anthill agent-harness framework, **bootstrapping
surface**. This is the durable, self-contained contract the
[`anthill-cli`](https://github.com/Dwight-D/anthill-cli) repository builds
against for install-time and integrity operations. It states what each command
does and why; it does not prescribe Go package layout. The binary is invoked as
`anthill`.

The runtime schema-owner surface (`backlog`, `esc`) is specified in that repo:
`docs/BACKLOG_V2_SPEC.md` (the backlog item model, lifecycle, and `backlog`
verbs) and `docs/CLI_INTERFACE_SPEC.md` (escalation records, managed by the
`anthill escalation` commands — a CLI feature that no framework skill reads or
writes); this document covers only
bootstrapping and integrity. The two surfaces ship in one binary — see
"Two roles of one binary" below.

## What the CLI is for

Anthill's install and operation are mostly **agent + user judgment**, not
automation — so the CLI is deliberately narrow. It exists to do the parts that
are purely mechanical and where determinism protects a framework invariant:

1. **Install** — hand an agent the authoritative instructions, then write the
   per-project template onto disk from the template embedded in the binary,
   idempotently (`anthill init`).
2. **Integrity** — detect framework-invariant files that are out of date and
   skill copies that predate the plugin, turning the framework's "flag
   upstream, don't fork" discipline into commands.

The CLI is never a hard dependency: everything mechanical it does is also
documented as a manual procedure in `INSTALLATION.md`. It is an accelerator and
a guarantee, not a gate.

## Design principles

- **The doc is authoritative, the binary is thin.** Instructions live in fetched
  Markdown (`BOOTSTRAP.md`, `INSTALLATION.md`), not baked into the binary where
  they would drift. `bootstrap` redirects to the doc; it does not embed the
  procedure.
- **Mechanical only.** The CLI never makes a derivation decision. It copies,
  stamps, validates, and hands off. Judgment stays with the agent and user.
- **Idempotent and non-destructive.** Re-running converges; nothing overwrites
  derived config or user edits without an explicit `--force`.
- **Recorded provenance.** Every `init` stamps the CLI version into
  `.anthill/framework.md` `installed-with`; `doctor` reads the installation
  against the embedded template.

## The embedded template

The CLI embeds the per-project template (`anthill-fw/template/`: the `.anthill/`
tree, the `.gitignore` block source and `CLAUDE.template.md`) via `go:embed`
from the monorepo root package. Template paths that are written with a leading
`.` are stored with a `dot-` prefix (`dot-anthill/`, `dot-gitignore`) and mapped
per path segment on write. The template holds no skills: they come from the
`anthill` plugin, or as project copies from `anthill skills install`. The CLI
version is the plugin version; `anthill init` stamps it into
`.anthill/framework.md` `installed-with`.

## Global conventions

Shared with the runtime surface (`docs/CLI_INTERFACE_SPEC.md` §2):

- **`--json`** on every command for machine-readable output; human tables
  otherwise.
- **Exit-code table:** 0 ok · 1 internal · 2 usage · 3 validation · 4 not-found
  · 5 conflict · 6 precondition.
- **stdout/stderr split:** results to stdout, diagnostics to stderr.
- The bootstrapping commands are **idempotent and non-destructive**: re-running
  converges, and nothing overwrites derived config or user edits without an
  explicit `--force`.

---

## Commands

### `anthill bootstrap [--open]`

Pure redirect; the headline entrypoint. Prints the canonical `BOOTSTRAP.md` URL
plus a compact agent-directed preamble ("You are installing Anthill. Read this
document, run `anthill init`, then drive the derivation session with the
user."). Zero side effects — safe to run in any directory, in or out of a repo.

- **Flags.** `--open` opens the URL in the platform browser (`start` on Windows,
  `open` on macOS, `xdg-open` on Linux) instead of printing.
- **`--json`.** `{ "entrypoint": "<url>", "preamble": "<text>" }`.
- **Exit codes.** 0 always (1 only if `--open` fails to launch a browser).
- Does **not** embed the install procedure — the fetched Markdown is
  authoritative so instructions cannot drift from the binary.

### `anthill init [--key-prefix XXX] [--workstream W]... [--force] [--dry-run]`

Installs or updates the per-project template. Target: `--root`, else
`ANTHILL_ROOT`, else the current directory (no walk-up). Writes no skills.
Idempotent: running it on an existing installation is how a project takes
template updates.

| Class | Files | Absent | Present, identical | Present, differs |
|---|---|---|---|---|
| framework-invariant | `.anthill/README.md`, `backlog/README.md`, `dispatch/README.md`, `escalations/README.md`, `supervisor/brief-template.md`, `supervisor/scratchpad/README.md` | write | skip | pristine legacy copy: overwrite ("updated"); otherwise keep and report "locally edited" (exit 0); `--force` overwrites |
| derived | every other `.anthill/**` file | write | skip | keep, never touched |
| `.gitignore` | framework block | create when inside a git repo | — | replace the block between `# >>> anthill (framework ignore rules) >>>` and `# <<< anthill <<<` (the earlier `anthill scaffold` markers are recognised); append when no block exists; outside a git repo: skipped with a note |
| `CLAUDE.template.md` | derive source | write only when `.anthill/` did not exist before the run | — | keep |

Then: fills `key-prefix` in `workstreams.md` when it holds the template
placeholder (`--key-prefix`, default from the directory name); creates
`backlog/<W>/.gitkeep` for each `--workstream W` and appends `W` to
`sweep-order`; stamps `.anthill/framework.md` `installed-with: anthill <version>
(<date>)`.

- **Output.** The manifest of created / updated / kept / locally-edited /
  unchanged files, then a pointer to the plugin or `anthill skills install`.
  `--json`: `{ "root", "dry_run", "created", "updated", "unchanged", "kept",
  "locally_edited", "gitignore", "key_prefix", "workstreams",
  "installed_with" }`.
- **Exit codes.** 0 (including locally edited files kept); 2 invalid
  `--key-prefix` or `--workstream`.

### `anthill version`

Prints `anthill <version>`; `--json`: `{ "version": "<version>" }`. Exit 0.

### Retired commands

`anthill scaffold` and `anthill sync` are hidden commands that exit 2:
"`anthill scaffold` is `anthill init`; skills come from the plugin or `anthill
skills install`" and "`anthill sync` is `anthill init` plus a plugin update; to
convert an older install run `anthill migrate`".

### `anthill doctor [--strict]`

One `doctor` covering both roles, reported as two labeled sections. Read-only.

**Section A — install integrity** (this spec):

- **structure** — the expected `.anthill/` tree is present.
- **derivation status** — which `.anthill/` files still hold template
  quote-blocks / `<angle-bracket>` fill-ins (i.e. remain un-derived). Reported
  as information, not a hard failure, except under `--strict`.
- **invariant files** — each framework-invariant file is identical to the
  template. A missing file or a pristine legacy copy is a `--strict` finding
  ("run `anthill init`"); a locally edited file is information.
- **skills** — without a `.anthill/skills.json` manifest: a legacy skill copy
  in `.claude/skills/` is a `--strict` finding ("run `anthill migrate`"); a
  non-Anthill skill using an Anthill skill name is information.

**Section B — runtime data integrity** (from `docs/CLI_INTERFACE_SPEC.md`):
`.anthill/` discoverable, required config present, `workstreams.md` sweep-order
names existing directories, `backlog validate --strict` clean, escalation
records well-formed, no answered-but-unapplied escalations.

- **Flags.** `--strict` — exit non-zero on any invariant-file or skill finding, any remaining
  placeholder, or any Section B failure (CI use).
- **`--json`.** `{ "ok": bool, "checks": [ { "section", "name", "ok",
  "detail" } ] }`.
- **Exit codes.** 0 healthy; 3 on an integrity problem (skill diff, structure
  gap, Section B failure; plus remaining placeholders under `--strict`).
- Serves `INSTALLATION.md` Step 6 and ongoing discipline.

---

## Two roles of one binary

The `anthill` binary carries two distinct responsibilities; keep them
conceptually separate:

1. **Bootstrapping / integrity** (this spec) — `bootstrap`, `init`,
   `version`, `doctor` §A. Install-time and upgrade; makes the two-tier
   "copy verbatim, don't fork" discipline enforceable rather than remembered.
2. **Schema ownership** (`docs/BACKLOG_V2_SPEC.md` for `backlog`,
   `docs/CLI_INTERFACE_SPEC.md` for `esc`) — `backlog`, `esc`, and `doctor` §B.
   Runtime; the sole writer of backlog/escalation record frontmatter,
   guarding and stamping every transition. The skills invoke its `backlog`
   verbs directly; `.anthill/backlog/bindings.md` summarizes them for the
   project.

`doctor` is the one command spanning both roles, reported as two labeled
sections.

## Out of scope

- The derivation session, `CLAUDE.md` authoring, and verification round-trip —
  agent + user judgment, driven from `INSTALLATION.md`.
- Any elevation of permissions — mode gating is a launcher concern
  (`tools/supervise.*`); the CLI never escalates a session.
- Editing general-tier skills — the CLI copies and verifies them; it never
  authors or patches them. Framework changes originate upstream and propagate by
  re-embedding at a new tagged release.
