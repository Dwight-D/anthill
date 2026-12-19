# Anthill monorepo and plugin-installed skills — implementation spec

Status: approved for implementation, 2026-12-19. Executable without the
conversation that produced it. Evidence behind the facts cited here:
`.anthill/supervisor/scratchpad/2026-12-19-monorepo-plugin-install.md` (the
findings report; `§n` below refers to its sections). User decisions:
`.anthill/supervisor/agenda.md`, "Current theme (2026-12-19)".

The document has two parts. **Part A** states what the system is once the
mission is done. **Part B** is the transition: the history merge, the waves
that build Part A, the consumer migration, and the user checklist. Each wave
in Part B is sized as one backlog item; the supervisor files one item per
wave.

---

# Part A — Target state

## A1. What Anthill is, physically

Anthill is one git repository, `github.com/Dwight-D/anthill`, checked out at
`E:\Dev\frameworks\anthill`. It holds three components and the Anthill
installation that coordinates work on them:

| Path | Component | What it is |
|---|---|---|
| `anthill-claude/` | the **plugin** | The Claude Code plugin named `anthill`: every Anthill skill, the agent types, the task-loop workflow, the hooks and the hooks module. The canonical source of every skill text. |
| `anthill-cli/` | the **CLI** | The Go program `anthill`: schema owner for backlog and escalations, the per-project installer (`anthill init`), the project-copy skill installer (`anthill skills`), the edit lock (`anthill lock`), the supervisor launcher (`anthill supervise`), `anthill doctor`. |
| `anthill-fw/` | the **framework** | The adoption docs (`INSTALLATION.md`, `CLI_SPEC.md`), the framework's history (`CHANGELOG.md`), and the per-project template (`template/`) that `anthill init` writes into a project. |
| `.anthill/`, `.claude/skills/release/`, `CLAUDE.md`, `tools/` | the **harness** | This repository's own Anthill installation (backlog, agenda, bindings) and its project skill `release`. |
| `anthill-factory/` | — | An independent repository (`myrstack-ab/anthill-factory`) checked out here and ignored by git. Not part of the monorepo. |

One version number covers the CLI and the plugin. A release is one tag
`vX.Y.Z` on this repository; it publishes both.

## A2. Directory layout

```
E:\Dev\frameworks\anthill\                     github.com/Dwight-D/anthill
├── go.mod                       module github.com/Dwight-D/anthill
├── go.sum
├── assets.go                    package anthill: embeds skills, template, plugin manifest
├── assets_test.go
├── README.md                    human entry point: what Anthill is, install, layout
├── BOOTSTRAP.md                 agent entry point (URL fetched by `anthill bootstrap`)
├── CHANGELOG.md                 release history of the monorepo, 0.16.0 onward
├── CLAUDE.md                    agent instructions for working in this repository
├── .gitignore  .gitattributes
├── .githooks/pre-commit         UTF-8 / U+FFFD guard (core.hooksPath=.githooks)
├── .github/workflows/ci.yml     Go job + plugin job
├── .claude-plugin/marketplace.json   marketplace `anthill`, one plugin `anthill` at ./anthill-claude
├── .claude/skills/release/SKILL.md   project skill: one release of CLI + plugin
├── tools/release.ps1            the release script the release skill drives
├── docs/specs/                  monorepo-level specs (this file)
├── .anthill/                    harness state of this repository (backlog, agenda, bindings…)
├── anthill-claude/              the plugin `anthill`
│   ├── .claude-plugin/plugin.json    name "anthill", version = THE version
│   ├── CHANGELOG.md             plugin release history through 0.15.0
│   ├── README.md
│   ├── agents/                  coder, thinker, researcher, sheets, explorer, loop-*
│   ├── hooks/                   hooks.json, register.tsx, features/, scripts/
│   │   └── scripts/cli-version.mjs   SessionStart: CLI-older-than-plugin warning
│   ├── skills/                  ALL skills (canonical):
│   │   ├── autonomous/ delegate/ dispatch/ dispatch-receive/ expedite/
│   │   ├── rehydrate/ submit/ supervisor/ triage/      (framework skills)
│   │   └── explore/ worker-explore/ session-profile/   (plugin-native skills)
│   ├── tests/  types/  workflows/task-loop.js  docs/specs/
├── anthill-cli/
│   ├── CHANGELOG.md             CLI release history through 0.8.0
│   ├── CLAUDE.md  README.md  docs/
│   ├── cmd/anthill/main.go
│   ├── internal/{backlog,bootstrap,cli,escalation,mdfile,session,skills,lock,tui,version}/
│   └── test/                    black-box e2e suite (builds ./cmd/anthill)
├── anthill-fw/
│   ├── CLAUDE.md  INSTALLATION.md  CLI_SPEC.md  CHANGELOG.md
│   └── template/                per-project template, stored with dot- names (A5)
│       ├── CLAUDE.template.md
│       ├── dot-gitignore
│       └── dot-anthill/{README.md, autonomy.md, decisions.md, resources.md,
│           framework.md, backlog/…, dispatch/…, escalations/…, supervisor/…,
│           task-loop/…}
└── anthill-factory/             (ignored; independent repo)
```

Facts the layout encodes:

- No tracked directory named `.anthill` exists outside the root harness
  `.anthill/` and the CLI's test fixtures `anthill-cli/test/testdata/*/`.
- No tracked directory named `.claude/skills` exists outside the root
  `.claude/skills/`.
- No `go.mod` exists below the root. A nested `go.mod` under `anthill-claude/`
  or `anthill-fw/` would cut that directory out of the root module and break
  the embeds.

## A3. Names

| Thing | Name |
|---|---|
| Repository / Go module | `github.com/Dwight-D/anthill` |
| CLI install | `go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@vX.Y.Z` (binary `anthill`) |
| Go import prefix for CLI packages | `github.com/Dwight-D/anthill/anthill-cli/internal/...` |
| Marketplace | `anthill` (root `.claude-plugin/marketplace.json`) |
| Plugin | `anthill`; plugin id `anthill@anthill` |
| Public install | `/plugin marketplace add Dwight-D/anthill`, then `/plugin install anthill@anthill` |
| Plugin skills | `anthill:<skill>`; slash form `/anthill:<skill>` |
| Agent types | `anthill:<type>` (`anthill:coder`, `anthill:thinker`, `anthill:researcher`, `anthill:sheets`, `anthill:explorer`, `anthill:loop-thinker`, `anthill:loop-coder`, `anthill:loop-researcher`, `anthill:loop-frontend-tester`) |
| Workflow | `anthill:task-loop` |
| Hooks-module state atoms | `atom({ plugin: 'anthill', key: … })`; `types/index.d.ts` registry key `'anthill'` |
| Tags | `vX.Y.Z` on this repository; first release `v0.16.0` |

The plugin ships twelve skills. Each SKILL.md frontmatter carries an install
mode under `metadata` (the Agent Skills frontmatter field for tool-specific
keys):

```yaml
metadata:
  anthill-install: project      # or: plugin-only
```

| Skill | `anthill-install` | Why |
|---|---|---|
| autonomous, delegate, dispatch, dispatch-receive, expedite, rehydrate, submit, supervisor, triage | `project` | framework skills; work from a project copy (`delegate` additionally needs the plugin's workflow and says so in its description) |
| session-profile | `project` | self-contained (locates `profile.mjs` beside its SKILL.md) |
| explore, worker-explore | `plugin-only` | need the plugin agent `anthill:explorer` |

## A4. Skill names: plugin skills and project copies

A project gets Anthill's skills in one of two ways:

1. **Plugin mode (default).** The plugin `anthill` is enabled (normally at
   user scope). Skills resolve as `anthill:<skill>`. The project holds no
   copies.
2. **Project-copy mode (fallback).** `anthill skills install` writes copies
   into the project's `.claude/skills/<skill>/`. These resolve by bare name
   (`/supervisor`). It exists because a project-scope plugin install does not
   take effect while the plugin is installed at user scope (§6.4), so a
   project cannot pin its skills through the plugin. The plugin may be
   enabled at the same time; its agents and workflow are then used by the
   copies.

Reference rules, which keep each chain inside one install:

- **Source text (the plugin's `skills/`) names every skill it invokes in
  qualified form**: the Skill tool name `anthill:dispatch-receive`, slash
  invocations `/anthill:autonomous`, agent preloads `skills: [anthill:autonomous]`.
  Agent types and the workflow are always qualified (`anthill:coder`,
  `anthill:task-loop`); they exist only in the plugin. Prose that only names
  a skill without asking for its invocation ("the supervisor skill") may stay
  plain.
- **Project copies are rendered, not copied verbatim.** `anthill skills
  install` rewrites every token `anthill:<name>` — `<name>` being the full
  run of `[a-z0-9-]` after the colon — to `<name>` exactly when `<name>` is a
  skill it installs. Every other `anthill:` token (agent types, the
  workflow, `plugin-only` skills) is left unchanged. The rendered bytes are
  what the copy's integrity is checked against.
- **Agents** (plugin-only, shared by both modes) preload `anthill:autonomous`
  and their frame says "a brief whose first line invokes `/anthill:autonomous`
  or `/autonomous` means follow it".
- **Launcher.** `anthill supervise` starts `/supervisor` when the project has
  `.claude/skills/supervisor/SKILL.md`, otherwise `/anthill:supervisor`.

Resolution when both installs are present in one session:

| Call site | Resolves to |
|---|---|
| user types `/supervisor` | the project copy |
| user types `/anthill:supervisor` | the plugin skill |
| a project copy invokes `dispatch-receive` (rendered bare) | the project copy |
| a plugin skill invokes `anthill:dispatch-receive` | the plugin skill |
| an agent preloads `anthill:autonomous` | the plugin skill |

Known cost in project-copy mode with the plugin enabled: the skill listing
holds both sets, and the agents' preloaded `autonomous` is the plugin's
version. `anthill doctor` reports the project-copy version against the plugin
version (A6.4) so skew is visible.

## A5. Embedded assets and the root Go module

`go.mod` sits at the repository root with `module github.com/Dwight-D/anthill`.
The root package `anthill` (`assets.go`) is the single place the binary gets
non-Go assets from:

```go
package anthill

//go:embed all:anthill-claude/skills
var skillsFS embed.FS

//go:embed all:anthill-fw/template
var templateFS embed.FS

//go:embed anthill-claude/.claude-plugin/plugin.json
var PluginManifest []byte

// Skills returns the plugin's skills directory, rooted so paths read "<skill>/SKILL.md".
func Skills() fs.FS
// Template returns the per-project template as stored (dot- names), rooted at template/.
func Template() fs.FS
```

- `go:embed` patterns cannot leave the embedding package's directory, so the
  embedding package must sit at an ancestor of both asset directories; the
  module root is the only such directory. This keeps exactly one copy of
  every skill (the plugin's) and one copy of the template (`anthill-fw/template/`).
- `go install …@vX.Y.Z` builds from the module zip of the tag, which contains
  every tracked file (no generated or ignored file is needed).
- **dot- naming.** Every template path segment that is written into a
  project with a leading `.` is stored with the prefix `dot-` instead
  (`dot-anthill/`, `dot-gitignore`, `dot-gitkeep`). The CLI maps `dot-X` to
  `.X` per segment when it writes. Stored names are never `.anthill`, so the
  CLI's walk-up root discovery and the plugin's `findRoot` never land in the
  template, and git never applies the template's ignore files to the
  repository's own tree.
- `internal/version.Version` is parsed from `PluginManifest` (`version`
  field) at package init. The plugin manifest is the only place the version
  is written.
- Go commands always name their targets: `. ./anthill-cli/...`. Never
  `./...` at the root: it walks into untracked `node_modules/` and the
  ignored `anthill-factory/` on disk.

## A6. CLI surface (install-related commands)

Exit codes follow the CLI's convention (`internal/cli/errors.go`): 0 ok,
1 error, 2 usage, 3 validation, 4 not found, 5 conflict, 6 precondition.
Every command supports `--json`. `anthill-fw/CLI_SPEC.md` is the contract for
the commands in this section; each wave that changes a command updates its
CLI_SPEC section in the same commit.

### A6.1 `anthill init [--key-prefix XXX] [--workstream W]… [--force] [--dry-run] [--skills]`

Writes the per-project Anthill installation into the target (the `--root`
flag, else `ANTHILL_ROOT`, else the current directory; no walk-up). Never
writes skills unless `--skills` is given. Idempotent: running it on an
existing installation is how a project takes template updates.

Per template file (paths after dot- mapping):

| Class | Files | Absent | Present, identical | Present, differs |
|---|---|---|---|---|
| framework-invariant | `.anthill/README.md`, `.anthill/backlog/README.md`, `.anthill/dispatch/README.md`, `.anthill/escalations/README.md`, `.anthill/supervisor/brief-template.md`, `.anthill/supervisor/scratchpad/README.md` | write | skip | matches a legacy blob of that path (A6.6) → overwrite ("updated"); otherwise keep and report "locally edited" (exit 0); `--force` overwrites |
| derived (specific tier) | every other `.anthill/**` file | write | skip | keep, never touched |
| `.gitignore` | `dot-gitignore` | create if inside a git repo | — | replace the block between `# >>> anthill (framework ignore rules) >>>` and `# <<< anthill <<<` (also recognises the earlier start marker `# >>> anthill scaffold (framework ignore rules) >>>`); append the block when no marker exists. Outside a git repo: skip with a note. |
| derive source | `CLAUDE.template.md` | write only when `.anthill/` did not exist before this run | — | keep |

Then: fill `key-prefix` in `workstreams.md` when it holds the template
placeholder (`--key-prefix`, default from the directory name, 2–5 letters);
create `backlog/<W>/.gitkeep` for each `--workstream W` and append `W` to
`sweep-order`; stamp `.anthill/framework.md` `installed-with: anthill <version>
(<date>)`. With `--skills`, run `anthill skills install` afterwards. Output: the
manifest of created / updated / kept / locally-edited files and a closing
pointer: "Skills: the anthill plugin (`/plugin marketplace add Dwight-D/anthill`,
`/plugin install anthill@anthill`), or `anthill skills install` for project
copies."

### A6.2 `anthill skills install | remove | list`

- `install [--force] [--dry-run]` — writes every `project`-mode skill from the
  embedded plugin skills into `.claude/skills/<skill>/` (every file of the
  skill directory), rendered per A4. Per file: absent → write; present and
  identical to the rendering → skip; present and pristine (hash recorded in
  the manifest, or a legacy blob, A6.6) → overwrite; otherwise refuse that
  skill (exit 5 after processing the rest) unless `--force`. Records
  `.anthill/skills.json` (`{"version": "<cli version>", "files": {"<path>":
  "<sha256 of rendered bytes>"}}`) and stamps framework.md
  `skills: project copy, anthill <version> (<date>)`.
- `remove [--dry-run]` — deletes every pristine copy (manifest hash match or
  legacy blob match) of every Anthill skill name, current or retired (`sync`),
  removes emptied skill directories and `.anthill/skills.json`, stamps
  `skills: plugin`. Copies that are not pristine stay and are listed; exit 5
  when any stayed.
- `list` — one row per Anthill skill: install mode, state in this project
  (`plugin` / `project copy` / `project copy, edited` / `legacy copy` /
  `other skill with this name`).

### A6.3 `anthill migrate [--keep-skills] [--dry-run]`

Converts an installation made by an `anthill` earlier than 0.16.0 (skill
copies from `scaffold`/`sync`, `tools/` scripts, `synced-through`
provenance). Idempotent. Steps:

1. Skills: a repository already in project-copy mode (`.anthill/skills.json`
   present) gets `skills install` and never loses its copies. Otherwise
   `skills remove` (default) or, with `--keep-skills`, `skills install`
   (pristine legacy copies are overwritten by rendered copies). `skills
   remove` is the only path that deletes copies, and it runs only when the
   repository has not opted into project copies.
2. Tools: deletes `tools/filelock.sh`, `tools/supervise.ps1`,
   `tools/supervise.sh` when each matches a legacy blob; keeps and lists any
   that do not; removes `tools/` when it is left empty.
3. Provenance: in `.anthill/framework.md`, the `synced-through` bullet (one or
   more lines) becomes `installed-with` and `skills` bullets; the rest of the
   file is untouched.
4. Runs `anthill init` on the root (invariant-file updates, `.gitignore`
   block).
5. Prints "references to review": every line in `CLAUDE.md` and
   `.anthill/**/*.md` that mentions `tools/filelock.sh`, `tools/supervise`,
   `anthill sync`, `anthill scaffold` or `.claude/skills/`, as `file:line`. It
   never edits those files.

Exit 0 when everything converted, 5 when something was kept because of local
edits.

### A6.4 `anthill doctor [--strict]` — Section A (install integrity)

| Check | Healthy | Severity |
|---|---|---|
| `structure` | every template directory exists (after dot- mapping) | hard |
| `derivation-status` | no template placeholders left | strict |
| `invariant-files` | each framework-invariant file identical to the template | strict ("run `anthill init`") when pristine-legacy; info when locally edited |
| `skills` | manifest present: every listed file exists and matches its hash (missing/edited → hard); manifest absent: no legacy copies (legacy copies present → strict, "run `anthill migrate`"); a non-Anthill skill using an Anthill name → info | see cell |
| `skills-version` | manifest `version` == CLI version | info |
| `plugin` | reads `$CLAUDE_CONFIG_DIR/plugins/installed_plugins.json` (default `~/.claude/plugins/…`; format `{"version":2,"plugins":{"<plugin>@<mkt>":[{"scope","version",…}]}}`), reports every `anthill@*` record with scope and version, flags version ≠ CLI version; also flags a leftover `anthill-claude@*` record | info |
| `legacy-tools` | no legacy `tools/filelock.sh` / `tools/supervise.*` | info |

### A6.5 `anthill version`, `anthill bootstrap`

`version` prints `anthill <version>`; `--json` → `{"version": "<version>"}`.
`bootstrap` prints (and with `--open` opens)
`https://raw.githubusercontent.com/Dwight-D/anthill/main/BOOTSTRAP.md`.
`scaffold` and `sync` are hidden commands that exit 2 with "`anthill
scaffold` is `anthill init`; skills come from the plugin or `anthill skills
install`" / "`anthill sync` is `anthill init` plus a plugin update; to convert
an older install run `anthill migrate`".

### A6.6 Legacy blob table

`anthill-cli/internal/bootstrap/legacy/blobs.txt` lists `<git blob sha1>
<install path>` for every version of every file the pre-0.16 CLI installed
verbatim: `.claude/skills/**`, the six framework-invariant files, `tools/*`.
It is generated once by `legacy/gen.sh` from the framework history reachable
from commit `c15b186153f515664891b29c77fb55b39fecf1fb` (paths as they were at
the framework repository's root) and is never regenerated. A file is "a
legacy blob" when the git blob hash of its bytes, or of its bytes with CRLF
normalised to LF, is listed for its path. A file that matches nothing is
treated as locally edited, so an unknown version is always kept, never
deleted.

### A6.7 `anthill lock claim|release|list`

The self-serve edit lock for a shared file. `claim <file> <worker>` → 0
claimed (also when already held by `<worker>`, or when a stale lock was taken
over — says so), 5 held by another (prints holder and age). `release <file>
<worker>` → 0 released or not held, 5 held by another. `list` → one line per
lock: file, holder, age in minutes. Root: walk-up resolution (`--root`,
`ANTHILL_ROOT`). Layout: `.anthill/locks/<key>/holder`, `<key>` = the path
relative to the root with `/` as `__`; `.anthill/locks/.gitignore` (`*`,
`!.gitignore`) written on first claim; claim is an atomic `mkdir`; a lock
older than `ANTHILL_LOCK_STALE_MIN` minutes (default 30, by directory mtime)
is stale; a repeat claim by the holder refreshes the mtime. Absolute paths
inside the root and backslash paths are normalised.

### A6.8 `anthill supervise [--dry-run] [--autocompact 200k] <mission…>`

Launches an unattended supervisor session from the installation root (walk-up
resolution): sets `ANTHILL_SUPERVISOR=1`, runs `claude --permission-mode
bypassPermissions --autocompact <value> --remote-control "<slash> <mission>"`
with inherited stdio, exits with claude's exit code. `<slash>` per A4
(launcher rule). `claude` not on PATH → exit 6. `--dry-run` prints the argv,
cwd and env additions (JSON with `--json`) without launching.

## A7. The plugin

- `anthill-claude/.claude-plugin/plugin.json`: `"name": "anthill"`, `"version"`
  (the version), description: "Anthill for Claude Code: the framework skills
  (supervisor, autonomous, triage, submit, dispatch, dispatch-receive,
  expedite, rehydrate, delegate), the task-loop workflow and its agent types,
  worker agent types (coder, thinker, researcher, sheets), the explore,
  worker-explore and session-profile skills, and session mods (timestamps,
  language sanitization, session-to-item correlation, Now pane with /ant,
  Spark node chips, supervisor compact hooks, CLI version check). Needs the
  anthill CLI."
- Root `.claude-plugin/marketplace.json`: `"name": "anthill"`, owner as today,
  `"plugins": [{"name": "anthill", "source": "./anthill-claude", "description": …}]`.
  No marketplace file inside `anthill-claude/`.
- `hooks/hooks.json` SessionStart gains an entry with matcher `startup`
  running `node "${CLAUDE_PLUGIN_ROOT}/hooks/scripts/cli-version.mjs" || true`
  (timeout 10). `cli-version.mjs`:
  1. Finds the project root by walking up from `CLAUDE_PROJECT_DIR` (else
     cwd) to a directory holding `.anthill/`; none → exit 0 silently.
  2. Reads its own version from `${CLAUDE_PLUGIN_ROOT}/.claude-plugin/plugin.json`.
  3. Runs `anthill version --json` (locating the binary the way
     `session-link.mjs` does; 5 s timeout) and compares the `version` field by
     numeric major.minor.patch.
  4. CLI missing → emits "Anthill: the anthill CLI is not on PATH; plugin
     <P> needs anthill <P> or newer: `go install
     github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@v<P>`". CLI older
     than the plugin → the same with "the installed anthill CLI is <C>".
     Equal or newer → no output.
  5. Output is the JSON form `{"systemMessage": "<line>", "hookSpecificOutput":
     {"hookEventName": "SessionStart", "additionalContext": "<line>"}}` so the
     user and the model both see it. Always exits 0.
- `hooks/scripts/supervisor-compact.mjs` HEADER names the procedures as "the
  supervisor skill (`/anthill:supervisor`, or `/supervisor` where the project
  carries its own copy) and .anthill/supervisor/bindings.md".
- Skill texts reference the CLI for locking and launching: `anthill lock
  claim <file> <your-name>` / `anthill lock release <file> <your-name>` (exit 5
  = held by another) in `autonomous` and `supervisor`; `anthill supervise
  <mission>` in `supervisor`.

## A8. Release and CI

- **Release** is the project skill `.claude/skills/release/SKILL.md` driving
  `tools/release.ps1 -Version X.Y.Z` from the repository root:
  1. Preflight: on `main`, clean tree, `git fetch`, `main == origin/main`,
     `X.Y.Z` greater than the current `plugin.json` version, tag `vX.Y.Z`
     absent locally and on `origin`.
  2. Gates: `go build . ./anthill-cli/...`, `go vet . ./anthill-cli/...`,
     `go test -count=1 . ./anthill-cli/...`; in `anthill-claude/`: `node --test
     tests/`, `claude plugin validate .`, `claude plugin test .`; at the root:
     `claude plugin validate .` (marketplace).
  3. Bump: write `X.Y.Z` into `anthill-claude/.claude-plugin/plugin.json`
     (LF, formatting preserved); in `CHANGELOG.md` turn `## Unreleased` into
     `## X.Y.Z — YYYY-MM-DD` and open a new empty `## Unreleased`.
  4. Re-run the Go tests (version parse), commit `Release vX.Y.Z`, annotated
     tag `vX.Y.Z`, `git push origin main`, `git push origin vX.Y.Z`.
  5. Install and verify: `go install ./anthill-cli/cmd/anthill`, `anthill
     version` prints `X.Y.Z`; then from a temp directory with `GOBIN=<temp>`
     `GOPROXY=direct` and `GONOSUMDB=github.com/Dwight-D/anthill`, `go install
     github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@vX.Y.Z` and run
     `<temp>/anthill version` (proves the public module zip builds,
     embeds included).
  6. Print the user's update steps: `/plugin marketplace update anthill`,
     `/plugin update anthill@anthill`, restart; in each consumer `anthill init`.
  The script writes files with LF endings and treats a push that reports
  success on stderr as success (backlog `ANT-26`, `ANT-6`: read both before
  writing the script).
- **CI** is `.github/workflows/ci.yml` on push and pull request, two jobs on
  `ubuntu-latest`: `go` (setup-go with `go-version-file: go.mod`; build, vet,
  `gofmt -l assets.go anthill-cli` empty, test — targets `. ./anthill-cli/...`)
  and `plugin` (setup-node 24, `node --test tests/` in `anthill-claude/`).
  `claude plugin validate/test` run in the release gate only (no Claude Code
  in CI).

## A9. This repository's harness

- Evidence commands (root): Go `go build . ./anthill-cli/... && go vet .
  ./anthill-cli/...`, `go test -count=1 . ./anthill-cli/...`; plugin (in
  `anthill-claude/`) `node --test tests/`, `claude plugin validate .`,
  `claude plugin test .`; marketplace (root) `claude plugin validate .`. CLI
  code under change runs as `go run ./anthill-cli/cmd/anthill --root
  <scratch dir>`.
- One checkout, one exclusive resource: one live writer in
  `E:\Dev\frameworks\anthill` at a time (a linked worktree under
  `.anthill/worktrees/` is a second resource). The supervisor commits harness
  state with path-scoped commits (`git commit -- <paths>`) so it never sweeps
  a worker's staged files.
- The harness runs in plugin mode: `.claude/skills/` holds only the project
  skill `release`.
- Workstreams keep their names; `framework` items land in
  `anthill-claude/skills/` and `anthill-fw/`; `cli` items in `anthill-cli/`
  (plus `assets.go`); plugin items route to `framework`.

---

# Part B — Transition

Part B is the migration section: it names what exists today and what each
step turns it into.

## B1. Rename map (today → target)

| Today | Target | Wave |
|---|---|---|
| repos `Dwight-D/anthill` (fw), `anthill-cli`, `anthill-claude`, parent (no remote) | one repo `Dwight-D/anthill`, fw history as first-parent line | 0 |
| `README.md`, `BOOTSTRAP.md` at fw root | stay at the repository root | 0 |
| every other fw root entry | `anthill-fw/…` | 0 |
| `*/.githooks/pre-commit` (3 identical) | `.githooks/pre-commit` | 0 |
| `*/.gitattributes` (3 identical, parent none) | `.gitattributes` | 0 |
| `anthill-cli/.github/workflows/ci.yml` | `.github/workflows/ci.yml` | 0 (moved), 1 & 6 (rewritten) |
| `anthill-cli/go.mod`, `go.sum`, module `github.com/Dwight-D/anthill-cli` | root `go.mod`, `go.sum`, module `github.com/Dwight-D/anthill`; imports `…/anthill/anthill-cli/…` | 1 |
| `anthill-fw/.claude/skills/<10>` | `anthill-claude/skills/<10>` (`sync` deleted in wave 3) | 1 |
| `anthill-fw/.anthill/**` | `anthill-fw/template/dot-anthill/**` (`.gitkeep`/`.gitignore` → `dot-gitkeep`/`dot-gitignore`) | 1 |
| `anthill-fw/.gitignore` | `anthill-fw/template/dot-gitignore` | 1 |
| `anthill-fw/CLAUDE.template.md` | `anthill-fw/template/CLAUDE.template.md` | 1 |
| `anthill-fw/tools/*` | `anthill-fw/template/tools/*` (wave 1), deleted (wave 5) | 1, 5 |
| `anthill-cli/internal/bootstrap/template/**` (vendored copy) | deleted | 1 |
| `anthill-cli/tools/vendor.ps1`, `TemplateRef`, `TemplateRepo` | deleted | 1, 3 |
| plugin `anthill-claude`, marketplace `anthill-claude` in `anthill-claude/.claude-plugin/marketplace.json` | plugin `anthill`, root marketplace `anthill` | 2 |
| `anthill-claude:<x>` everywhere live | `anthill:<x>` | 2 |
| agents `skills: [autonomous]` | `skills: [anthill:autonomous]` | 2 |
| `anthill scaffold`, `anthill sync`, `sync` skill | `anthill init`, `anthill skills`, `anthill migrate`; hidden stubs | 3, 4 |
| `synced-through` in framework.md | `installed-with`, `skills` | 3, 4 |
| `tools/filelock.sh`, `tools/supervise.{ps1,sh}` | `anthill lock`, `anthill supervise` | 5 |
| `internal/version` const `0.8.0`; plugin.json `0.15.0` | version parsed from plugin.json; first shared release `0.16.0` | 6, 8 |
| `anthill-cli/tools/release.ps1`, skills `release` + `release-plugin` | `tools/release.ps1`, skill `release` | 6 |
| tags `v0.0.1..v0.8.0` (cli), `v0.4.1..v0.15.0` (plugin) | stay on the archived repos; monorepo tags start at `v0.16.0` | 0, 8 |
| parent `.claude/skills/<10 general>`, parent `tools/{filelock.sh,supervise.*}` | removed by `anthill migrate` | 9 |

## B2. Operating constraints for the whole mission

- Waves run in order; each starts only when the previous one is committed,
  pushed and its acceptance checks pass. From wave 1 on there is one
  checkout, so one live writer at a time.
- No release happens between wave 1 and wave 8. Nothing is tagged before
  wave 8.
- Never force-push. A rejected push → `git fetch`, merge or rebase the local
  work (never rewrite pushed commits), push again.
- Workers may edit the CLAUDE.md files, `.claude/settings*.json` in this
  repository, CI config and the root `.claude/skills/` copy where their wave
  names them. The user's `~/.claude/settings.json` is a user checklist step.
- Each wave adds its consumer-visible entries to the root `CHANGELOG.md`
  under `## Unreleased` (the file exists from wave 1).
- A wave that changes a command updates that command's section of
  `anthill-fw/CLI_SPEC.md` in the same commit.
- Acceptance checks run from `E:\Dev\frameworks\anthill` unless stated.

## B3. Hazards and how the plan disarms them

| Hazard | Where it bites | Disarm |
|---|---|---|
| Nested skills load: Claude Code loads `.claude/skills` in subdirectories that are not gitignored, as `<dir>:<name>` on a clash (§4.3) | from wave 0 until wave 1: `anthill-fw/.claude/skills/*` and `anthill-cli/internal/bootstrap/template/.claude/skills/*` are tracked | wave 1 runs directly after wave 0 and removes both; until then no session works with files under those trees except wave 1's worker. Afterwards the skills live in `anthill-claude/skills/` (not a `.claude/skills` path). `assets_test.go` fails on any tracked-path `.claude/skills` directory other than the root's. |
| CLI walk-up capture: `resolveRoot` and `supervisor-compact.mjs findRoot` stop at the first `.anthill/` going up | same window: `anthill-fw/.anthill/`, `anthill-cli/internal/bootstrap/template/.anthill/` | wave 1 stores the template as `dot-anthill/` and deletes the vendored copy; `assets_test.go` fails on any `.anthill` directory outside the root's `.anthill/` and `anthill-cli/test/testdata/`. Workers pass `--root` to `go run` invocations. |
| Template ignore files applying to the repo | a stored `template/.gitignore` or `scratchpad/.gitignore` would ignore files of the template tree itself | dot- naming (`dot-gitignore`) |
| `./...` at the root | walks untracked `node_modules/`, ignored `anthill-factory/` | targets always `. ./anthill-cli/...` (A5) |
| Nested `go.mod` | cuts a directory out of the module; embed fails | never add one (A2); the Go job would fail to build |
| Root `.gitignore` sub-repo block | the parent ignores `/anthill-fw/ /anthill-cli/ /anthill-claude/`, which would hide new files there once tracked | wave 0 hygiene removes the block (keeps `/anthill-factory/`) |
| Module zip validity: every tracked path must be a valid module file path (no `:`, `*`, `?`, `"`, `<`, `>`, `|`, `'`, `` ` ``, `;`; no case-only collisions; no Windows reserved names) | `go install …@vX.Y.Z` | the proxy-build check after wave 1's push and in every release (A8 step 5) |
| Name shadowing: consumers' `.claude/skills/<general>` copies win bare names over the plugin and carry `anthill-claude:` agent types | parent, spark, battlehounds after the plugin swap | user checklist orders: install CLI 0.16.0 → swap plugin → `anthill migrate` before the first skill invocation |
| Plugin swap breaks the harness mid-mission | the user's installed plugin `anthill-claude` 0.15.0 stays cached and active until the user swaps it; the parent's copies reference `anthill-claude:` agent types | the swap happens only in the user checklist after wave 8; waves 1–8 run on the installed 0.15.0 plugin and the parent's existing skill copies. Observed 2026-12-19: a `directory` marketplace serves the plugin's workflow script live from the checkout, so after wave 2 a by-name `anthill-claude:task-loop` launch asks for `anthill:<type>` agents the old install lacks. Remedy: launch from a session-local copy of the script with `agentType` patched to `anthill-claude:${type}` (Workflow `scriptPath`); start no new sessions here until the swap |

## B4. Wave 0 — history merge (stock git, fast-forward push)

**Goal.** `Dwight-D/anthill` `main` holds the merged history of all four
repositories (fw unrewritten as the base, so the push is a fast-forward), and
`E:\Dev\frameworks\anthill` is a checkout of it.

**Preconditions** (the supervisor establishes them before launch):
1. The parent repository is clean and committed (the open harness changes,
   intake items and this spec included).
2. `anthill-fw`, `anthill-cli`, `anthill-claude`: on `main`, clean, `main ==
   origin/main`. Record the three SHAs (today `c15b186`, `2f2aa36`,
   `b714587`).
3. For step 5 only: no session, worker, editor or terminal holds files under
   `anthill-fw/`, `anthill-cli/`, `anthill-claude/` (Windows refuses to move
   open directories).

Commands (Git Bash). Staging directory `E:\Dev\frameworks\anthill-mono`,
temporary clones under `E:\Dev\frameworks\_mono-tmp\`.

**Step 1 — base: fw, moved into `anthill-fw/` by a normal commit.**
```bash
cd /e/Dev/frameworks
git clone --no-tags git@github.com:Dwight-D/anthill.git anthill-mono
cd anthill-mono
git rev-parse HEAD                       # must equal the recorded fw SHA
mkdir anthill-fw
git ls-tree --name-only HEAD | grep -vx -e README.md -e BOOTSTRAP.md |
  while read -r p; do git mv "$p" anthill-fw/; done
git diff --cached -M100% --name-status | grep -v '^R100'   # must print nothing
git commit -m "Monorepo: move the framework into anthill-fw/ (README.md and BOOTSTRAP.md stay at the root)"
```

**Step 2 — merge the parent harness (no collisions: fw moved first).**
```bash
git fetch --no-tags /e/Dev/frameworks/anthill main:refs/remotes/parent/main
git merge --allow-unrelated-histories --no-ff -m "Monorepo: merge the Anthill installation harness" parent/main
export MSYS_NO_PATHCONV=1   # Git Bash would rewrite `parent/main:.anthill` as a path
for p in .anthill .claude .gitignore CLAUDE.md tools docs; do
  [ "$(git rev-parse HEAD:$p)" = "$(git rev-parse parent/main:$p)" ] || echo "MISMATCH $p"; done
```

**Step 3 — CLI and plugin, each moved into its subdirectory in a temporary
clone, then merged.**
```bash
move_into() {   # $1 = source checkout, $2 = subdir name
  rm -rf /e/Dev/frameworks/_mono-tmp/$2
  git clone --no-tags "$1" /e/Dev/frameworks/_mono-tmp/$2
  ( cd /e/Dev/frameworks/_mono-tmp/$2 && mkdir "$2" &&
    git ls-tree --name-only HEAD | grep -vx "$2" | while read -r p; do git mv "$p" "$2"/; done &&
    git commit -m "Monorepo: move into $2/" )
  git fetch --no-tags /e/Dev/frameworks/_mono-tmp/$2 main:refs/remotes/$2/main
  git merge --allow-unrelated-histories --no-ff -m "Monorepo: merge $2" $2/main
}
move_into /e/Dev/frameworks/anthill/anthill-cli    anthill-cli
move_into /e/Dev/frameworks/anthill/anthill-claude anthill-claude
[ "$(git rev-parse HEAD:anthill-cli)"    = "$(git -C /e/Dev/frameworks/anthill/anthill-cli    rev-parse 'HEAD^{tree}')" ] || echo MISMATCH cli
[ "$(git rev-parse HEAD:anthill-claude)" = "$(git -C /e/Dev/frameworks/anthill/anthill-claude rev-parse 'HEAD^{tree}')" ] || echo MISMATCH claude
```
Only `main` of each repository is carried. Old tags are not fetched.

**Step 4 — hygiene commits** (one commit each, in this order):
1. `.gitignore`: delete the "Embedded project repositories" block; keep
   `/anthill-factory/` under the comment "anthill-factory is an independent
   repository checked out here; never tracked".
2. `.gitattributes` at the root with `* text=auto eol=lf`; `git rm` the three
   component copies after confirming each holds exactly that line.
3. `git add --renormalize .` → commit "Normalize line endings to LF" (only the
   parent's CRLF files change; check `git diff --cached --stat`).
4. `git mv anthill-fw/.githooks .githooks`; `git rm -r anthill-cli/.githooks
   anthill-claude/.githooks` after `cmp` shows all three `pre-commit` files
   identical.
5. `git mv anthill-cli/.github .github`; in `ci.yml` add
   `defaults: { run: { working-directory: anthill-cli } }` to the job so it
   stays green until wave 1.
6. Root `README.md` and `BOOTSTRAP.md`: rewrite relative links so they
   resolve (`INSTALLATION.md` → `anthill-fw/INSTALLATION.md`, `CLI_SPEC.md` →
   `anthill-fw/CLI_SPEC.md`, `.claude/skills` → `anthill-fw/.claude/skills`,
   `.anthill/…` → `anthill-fw/.anthill/…`). Link targets only; prose is wave 7.

**Step 4 checks.** `cd anthill-cli && go build ./... && go test ./...` exit 0;
`cd anthill-claude && node --test tests/` exit 0; `git log --follow --oneline
anthill-cli/internal/cli/root.go | tail -3` shows pre-merge commits;
`git merge-base --is-ancestor <fw SHA> HEAD` exit 0.

**Step 5 — push and local cut-over.**
```bash
git push -u origin main                     # plain push; a rejection means stop and report
cd /e/Dev/frameworks
mkdir anthill-premono
mv anthill/anthill-fw anthill/anthill-cli anthill/anthill-claude anthill-premono/
cd anthill
git remote add origin git@github.com:Dwight-D/anthill.git
git fetch origin
git merge --ff-only origin/main             # parent main is an ancestor of the merge
git branch -u origin/main
git config core.hooksPath .githooks
git status --short                          # only untracked/ignored local files
```
If `--ff-only` fails (the parent got commits after step 2): `git merge
origin/main`, run the step 4 checks, `git push origin main`.

**Report.** The new `main` SHA; the step 2/3 tree checks; the local feature
branches left in `E:\Dev\frameworks\anthill-premono\*` (today: fw
`feat/distillation-cache`, `task-loop-ANT-30`, `task-loop-ANT-45`; cli
`task-loop-ANT-32..46` (6); claude `task-loop-ANT-27..49` (10)) — they are
listed for the user, never deleted.

Path: trivial (verify `manual` + `build`). Checkout: staging clone, then the
main checkout for step 5.

## B5. Waves 1–9

Gate commands referenced below — **G-go**: `go build . ./anthill-cli/... &&
go vet . ./anthill-cli/... && test -z "$(gofmt -l assets.go anthill-cli)"`,
then `go test -count=1 . ./anthill-cli/...`. **G-plugin**: in
`anthill-claude/`, `node --test tests/ && claude plugin validate . && claude
plugin test .`. **G-mkt**: at the root, `claude plugin validate .`.

### Wave 1 — root module, layout, assets

Files:
- `go.mod`, `go.sum` (moved from `anthill-cli/`; module line
  `github.com/Dwight-D/anthill`); every `.go` file under `anthill-cli/`
  (import prefix `github.com/Dwight-D/anthill-cli/` →
  `github.com/Dwight-D/anthill/anthill-cli/`); `go mod tidy`.
- Moves per B1 rows for wave 1 (skills to `anthill-claude/skills/`, fw
  template to `anthill-fw/template/` with dot- names, delete
  `anthill-cli/internal/bootstrap/template/` and `anthill-cli/tools/vendor.ps1`).
  Before deleting the vendored copy, prove the moved template plus the ten
  skills is byte-identical to it (path-mapped `diff -r`); record the output.
- `assets.go`, `assets_test.go` (A5).
- `anthill-cli/internal/bootstrap/embed.go`, `payload.go`: the payload is
  built from `anthill.Template()` with dot- mapping, plus the ten framework
  skills (named list, `sync` included) mounted at `.claude/skills/`, so every
  payload path and byte equals the pre-wave payload and the CLI behaves
  exactly as before. (`testing/fstest.MapFS` over a built map is acceptable
  for `TemplateFS()`.) `TemplateRef` keeps its value until wave 3.
- `.github/workflows/ci.yml`: drop `working-directory`; Go job targets
  `. ./anthill-cli/...`, `go-version-file: go.mod`.
- Root `.gitignore`: `/anthill`, `/anthill.exe`, `.idea/`, `.anthill/worktrees/`.
- Root `CHANGELOG.md` (header + `## Unreleased`); one-line headers on
  `anthill-cli/CHANGELOG.md` ("CLI release history through 0.8.0; later
  releases: ../CHANGELOG.md") and `anthill-claude/CHANGELOG.md` (same, 0.15.0).
- Root `README.md`/`BOOTSTRAP.md` links re-pointed to the moved paths.
- Harness config for one repository: `.anthill/resources.md` (one checkout),
  `.anthill/task-loop/bindings.md` (A9 commands, lease = the checkout),
  `.anthill/supervisor/bindings.md` (evidence commands, layout facts),
  `.anthill/backlog/workstreams.md` (where `framework`/`cli` items land,
  evidence), `.anthill/autonomy.md` (Go commands at the root),
  `anthill-cli/CLAUDE.md` "Evidence for done" line.

Tests: all existing Go tests unchanged and green; `assets_test.go`: `Skills()`
holds `SKILL.md` for each expected skill (a name list in the test: thirteen
in wave 1, twelve once wave 3 deletes `sync`), `Template()` has no path
segment starting with `.`, `PluginManifest` parses with a semver `version`;
the repository tree, walked from the module root skipping `.git`,
`node_modules`, `anthill-factory` and the root `.anthill/`, has no
`.claude/skills` directory other than the root's and no `.anthill` directory
outside `anthill-cli/test/testdata/`; a bootstrap unit test for the dot-
mapping. Plus G-plugin (skill files moved into the
plugin).

Acceptance: G-go, G-plugin; after push, from a temp dir: `GOBIN=<temp>
GOPROXY=direct GONOSUMDB=github.com/Dwight-D/anthill go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@<pushed SHA>`
and `<temp>/anthill version` succeed; `anthill-cli/test` still builds
`./cmd/anthill` from `anthill-cli/`.

Path: tested (unit). Checkout: main.

### Wave 2 — plugin rename and qualified references

Files:
- `anthill-claude/.claude-plugin/plugin.json` (name, description A7); delete
  `anthill-claude/.claude-plugin/marketplace.json`; create root
  `.claude-plugin/marketplace.json`.
- `workflows/task-loop.js` (`agentType: \`anthill:${type}\``, spec comment
  path), `agents/*.md` (preloads `anthill:autonomous`, `anthill:worker-explore`;
  loop-* descriptions; worker frame text per A4), `hooks/features/now-pane.tsx`,
  `hooks/features/spark-nodes.tsx` (atom plugin key), `types/index.d.ts`,
  `hooks/scripts/supervisor-compact.mjs` (HEADER, A7).
- All twelve `anthill-claude/skills/*/SKILL.md`: `metadata.anthill-install`
  (A3); every invoked skill, agent type and workflow qualified per A4
  (`dispatch` → `/anthill:dispatch-receive`, `rehydrate` →
  `anthill:supervisor`, `supervisor` → `anthill:rehydrate`/`anthill:submit`/
  `anthill:delegate`/`anthill:explore`, its subagent table `anthill:coder` …,
  `delegate` → `anthill:task-loop` and "Requires the anthill plugin", `explore`
  → `anthill:explorer`/`anthill:worker-explore`; briefs open with
  `/anthill:autonomous`). The `sync` skill is left as is (deleted in wave 3).
- Living plugin docs: `anthill-claude/README.md` install lines and names,
  `docs/specs/spec-task-loop.md`, `spec-item-plan.md`,
  `spec-supervisor-context.md`, `spec-spark-nodes.md` — current-behavior
  references only.
- Not touched: test fixtures and assertions about historical item data
  (`tests/fixtures/now-pane/*`, `now-pane-model.spec.mjs` title assertions),
  CHANGELOG histories.

Tests: `tests/agents.spec.mjs` (expected preloads, frame text),
`tests/task-loop.spec.mjs` (agentType strings, `replace('anthill:', '')`),
new `tests/skills.spec.mjs`: every skill has `metadata.anthill-install` ∈
{project, plugin-only}; no bare slash invocation `/(<skill names>)\b` not
preceded by `anthill:`; every `anthill:<x>` names a skill, an agent file or a
workflow file of the plugin; agent `skills:` entries are `anthill:`-qualified
or external (`xlsx`). G-plugin, G-mkt, G-go (CLI tests embed the skills).

Acceptance: the gates; `grep -rn "anthill-claude:" --include=*.md
--include=*.js --include=*.mjs --include=*.tsx --include=*.ts --include=*.json
anthill-claude .claude-plugin` hits only fixtures, history assertions and
CHANGELOGs; `claude plugin validate .` accepts the `metadata` frontmatter (if
it rejects it: use a top-level `anthill-install:` key, and if that is also
rejected, report — the CLI then reads the mode from a list in `assets.go`).

Path: tested (unit). Checkout: main.

### Wave 3 — `anthill init` owns the template; scaffold and sync retire

Files:
- `anthill-cli/internal/bootstrap/*`: payload = template only (skills
  unmounted); `TemplateRef`, `TemplateRepo`, `sync.go`, the synced-through
  machinery deleted; `framework.go` stamps `installed-with` / `skills`
  bullets (generic marker stamp); `.gitignore` block markers per A6.1;
  framework-invariant list = the six `.anthill` files; legacy table
  `legacy/blobs.txt` + `legacy/gen.sh` + lookup (A6.6).
- `anthill-cli/internal/cli/lifecycle.go` (`init` per A6.1, without
  `--skills` until wave 4), `bootstrap.go` (`scaffold`/`sync` hidden stubs,
  `version` without template ref), `root.go`; doctor Section A per A6.4
  except the manifest branch and `plugin` (wave 4).
- Template text (`anthill-fw/template/dot-anthill/framework.md`, `README.md`,
  `supervisor/bindings.md`, `supervisor/brief-template.md`): provenance
  bullets `installed-with`, `skills`; skills come from the plugin (or project
  copies); no `anthill sync`, no `.claude/skills/<x>/SKILL.md` paths.
- Delete `anthill-claude/skills/sync/`.
- `anthill-fw/CLI_SPEC.md`: "The embedded template", `init`, `version`,
  `doctor`, retired-command stubs.

Tests: delete `test/sync_test.go`, `test/version_ref_test.go`; rewrite
`test/scaffold_test.go` as `test/init_template_test.go` (fresh install
manifest, idempotent re-run, derived file kept, invariant pristine-legacy
updated, invariant edited kept/`--force`, `.gitignore` old-marker block
replaced, outside-git note, `CLAUDE.template.md` only on fresh install);
update `test/init_doctor_test.go`, `test/doctor_integrity_test.go`,
`test/bootstrap_test.go`, `test/version_test.go`,
`internal/bootstrap/{bootstrap_test,scaffold_regression_test,doctor_falsepos_test}.go`;
new unit tests for the legacy lookup (raw and CRLF-normalised match, unknown
→ edited) and the stubs' exit 2. G-go, G-plugin.

Path: tested (unit). Checkout: main.

### Wave 4 — project-copy skills and `anthill migrate`

Files:
- `anthill-cli/internal/skills/` (render per A4, install/remove/list,
  manifest `.anthill/skills.json`), `internal/cli/skills.go`,
  `internal/cli/migrate.go`, `init --skills`, doctor `skills` manifest branch,
  `skills-version`, `plugin`, `legacy-tools` checks.
- `anthill-fw/CLI_SPEC.md`: `skills`, `migrate`, doctor.

Tests: unit — rendering rewrites `anthill:<installed skill>` only (agent
types, `anthill:task-loop`, `plugin-only` skills untouched; `dispatch` vs
`dispatch-receive` token boundaries); for every shipped skill the rendered
copy contains no `anthill:<installed skill>` token and every remaining
`anthill:<x>` names a file in `anthill-claude/agents/` or
`anthill-claude/workflows/` (read from disk relative to the test). e2e —
`skills install` (fresh, idempotent, upgrade of a manifest-pristine copy,
refuse edited, `--force`), `skills remove` (pristine removed, edited kept →
exit 5, legacy `sync` copy removed), `skills list`; `migrate` on a fixture
built from the c15b186 payload (committed under
`anthill-cli/test/testdata/legacy-install/` with dot- names, `dot-claude/skills/…`,
mapped at test setup, so no tracked `.claude/skills` appears) (skills and tools removed, framework.md
converted, references listed, idempotent), with `--keep-skills`, and on a
repository holding `.anthill/skills.json` (copies kept and re-rendered); doctor
states incl. a fake `installed_plugins.json` via `CLAUDE_CONFIG_DIR`. G-go.

Path: tested (unit). Checkout: main.

### Wave 5 — `anthill lock` and `anthill supervise`

Files: `anthill-cli/internal/lock/`, `internal/cli/lock.go`,
`internal/cli/supervise.go`; delete `anthill-fw/template/tools/`; skill texts
`anthill-claude/skills/autonomous/SKILL.md`, `supervisor/SKILL.md` (A7);
template text that mentions the scripts; `anthill-fw/CLI_SPEC.md` sections;
`anthill-claude/docs/specs/spec-supervisor-context.md` launcher reference.

Tests: unit — key encoding (relative, absolute inside root, backslashes),
claim/claim-by-holder/claim-by-other/stale takeover with
`ANTHILL_LOCK_STALE_MIN=0`, release by holder/other/absent, `.gitignore`
written; a lock dir created by the bash script layout is read correctly.
e2e — exit codes 0/5/2, `--json`; `supervise --dry-run --json` argv for a
project with and without `.claude/skills/supervisor/SKILL.md`, env
`ANTHILL_SUPERVISOR=1`, cwd = root; `claude` absent from PATH → 6. G-go,
G-plugin.

Acceptance also: `grep -rn "filelock.sh\|tools/supervise" anthill-claude/skills
anthill-fw/template anthill-fw/INSTALLATION.md anthill-fw/CLI_SPEC.md` prints
nothing.

Path: tested (unit). Checkout: main.

### Wave 6 — one version, one release, CI, version-check hook

Files: `anthill-cli/internal/version/version.go` (parsed from
`anthill.PluginManifest`), `version_test.go`; `tools/release.ps1` (A8);
delete `anthill-cli/tools/release.ps1`; `.claude/skills/release/SKILL.md`
rewritten for A8; delete `.claude/skills/release-plugin/`;
`.github/workflows/ci.yml` (A8, both jobs);
`anthill-claude/hooks/hooks.json` + `hooks/scripts/cli-version.mjs` (A7);
`anthill-claude/README.md` hook list.

Tests: Go — `version.Version` equals the manifest version and is semver;
plugin — `tests/cli-version.spec.mjs` with stub `anthill` binaries on PATH
(missing, older, equal, newer, garbage output, timeout) and a project with/
without `.anthill/`; asserts JSON shape and silence. Release script —
`tools/release.ps1 -Version 0.16.0 -DryRun` runs preflight and gates, prints
the planned edits, changes nothing (the script supports `-DryRun`). G-go,
G-plugin, G-mkt.

Path: tested (unit). Checkout: main.

### Wave 7 — docs and agent instructions

Files:
- `README.md` (root): what Anthill is; the three components; install (CLI
  `go install …@latest`, plugin marketplace + install, `anthill init` in a
  project, derivation via `BOOTSTRAP.md`); project-copy fallback; upgrading
  (`/plugin update anthill@anthill`, `go install …@latest`, `anthill init`);
  layout (A2); development (A9 commands, release skill).
- `BOOTSTRAP.md`: Step 1 = install CLI + plugin, `anthill init`; Step 2 =
  derivation per `anthill-fw/INSTALLATION.md`.
- `anthill-fw/INSTALLATION.md`: prerequisites (CLI, plugin), steps rebuilt
  around `anthill init`; skills from the plugin; project-copy mode; ongoing
  discipline (upgrade = plugin update + `anthill init`); the plugin section
  folded into the main flow (the plugin is required).
- `anthill-fw/README.md` (if it remains: the framework concepts; two tiers =
  plugin skills / `.anthill/` config) — or fold into the root README and
  delete; worker's call, stated in the report.
- `anthill-cli/README.md`, `anthill-cli/docs/BOOTSTRAP_CLI_SPEC.md` (install
  path, `init`), `anthill-cli/docs/CLI_INTERFACE_SPEC.md` (install path).
- `CLAUDE.md` (root): the monorepo (A1), safety invariants with the skill
  rule "canonical skills are `anthill-claude/skills/`; editing them is
  framework maintenance; this repository runs the installed plugin",
  release acts (one tag `vX.Y.Z`), backlog scope paths.
  `anthill-fw/CLAUDE.md`: docs + template; skills live in the plugin.
  `anthill-cli/CLAUDE.md`: contracts paths (`../anthill-fw/CLI_SPEC.md`), no
  vendoring, evidence commands, release acts.
- Harness prose: `.anthill/framework.md` (role text: canonical skills in
  `anthill-claude/skills/`, plugin mode), `.anthill/supervisor/bindings.md`
  (skill locations).
- `CHANGELOG.md` (root): the 0.16.0 entry with a "Migrating from anthill
  0.8 / plugin anthill-claude 0.15" section (B6 steps).

Tests: none (docs). Acceptance: every relative link in the edited files
resolves (`lychee --offline` or a grep-and-test-path loop; report which);
`grep -rn "anthill sync\|anthill scaffold\|anthill-claude@anthill-claude\|Dwight-D/anthill-cli"`
over the edited files hits only migration sections.

Path: trivial (verify `manual`). Checkout: main.

### Wave 8 — release v0.16.0 and archive the old repositories

Steps:
1. Run the `release` skill with version `0.16.0` (A8), all gates green, tag
   pushed, proxy install verified.
2. Pointer READMEs, from `E:\Dev\frameworks\anthill-premono\anthill-cli` and
   `…\anthill-claude` (on `main`, pulled): replace `README.md` with a pointer
   — CLI: "Archived. The Anthill CLI lives in
   https://github.com/Dwight-D/anthill (`anthill-cli/`). Install: `go install
   github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@latest`. Tags here
   (v0.0.1–v0.8.0) stay installable as `github.com/Dwight-D/anthill-cli/cmd/anthill@v0.8.0`."
   Plugin: "Archived. The plugin is now `anthill` in
   https://github.com/Dwight-D/anthill: `/plugin marketplace add
   Dwight-D/anthill`, `/plugin install anthill@anthill`, then `/plugin
   uninstall anthill-claude@anthill-claude`." Commit, plain push.
3. `gh repo archive Dwight-D/anthill-cli --yes`; `gh repo archive
   Dwight-D/anthill-claude --yes`.

Acceptance: `gh repo view Dwight-D/anthill-cli --json isArchived` true (both);
`git ls-remote --tags origin v0.16.0` non-empty; `anthill version` = 0.16.0.

Path: trivial (verify `manual`). Checkout: main, then the two premono
checkouts (one writer each).

### Wave 9 — consumer migration

Runs after the user checklist steps U3–U5 (CLI 0.16.0 installed, plugin
swapped, restart). Per consumer, in its root:

1. `anthill migrate --dry-run`, review; `anthill migrate` (plugin mode) or
   `anthill migrate --keep-skills` (project-copy mode).
2. Resolve the printed "references to review" in `.anthill/**` (harness
   config is editable); list `CLAUDE.md` references for the user unless the
   consumer's own rules let the worker edit it.
3. `anthill doctor` healthy (no hard failures; `skills` healthy).
4. Commit "Migrate Anthill to the plugin model (anthill 0.16.0)".

Consumers:
- **This repository** — plugin mode. Removes the ten root `.claude/skills/`
  copies and the root `tools/{filelock.sh,supervise.ps1,supervise.sh}`
  (`tools/release.ps1` stays). Run first, before any skill is invoked in a
  session here; the user may run it from a terminal (U5). Commit and push.
- **spark** (WSL, `zsh -i`, checkout under `~/code/`) and **battlehounds** —
  mode and location per the open decisions (B8). Commit on a branch
  `anthill-0.16-migration`; pushing/merging is the user's call.

Path: trivial (verify `manual`). Checkout: each consumer's checkout.

## B6. Consumer migration procedure (for any installation on anthill ≤ 0.8)

1. Install the CLI: `go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@v0.16.0`
   (same binary name; it overwrites the old one in `GOBIN`).
2. Plugin: `/plugin uninstall anthill-claude@anthill-claude`, `/plugin
   marketplace remove anthill-claude`, `/plugin marketplace add
   Dwight-D/anthill`, `/plugin install anthill@anthill`, restart.
3. In the project: `anthill migrate` (or `--keep-skills`), review, `anthill
   doctor`, commit.
4. Replace `bash tools/filelock.sh …` with `anthill lock …` and
   `tools/supervise.*` with `anthill supervise …` wherever the project's own
   docs mention them (migrate lists the lines).

## B7. User checklist

| # | When | Action |
|---|---|---|
| U1 | before wave 0 | Confirm quiescence for the cut-over (no editors/terminals in the three sub-checkouts). |
| U2 | after wave 0 | Decide the fate of the local feature branches listed in the wave 0 report (`E:\Dev\frameworks\anthill-premono`). Delete `E:\Dev\frameworks\anthill-mono` and `_mono-tmp` when satisfied. |
| U3 | after wave 8 | `go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@v0.16.0` on Windows and in WSL (`zsh -i`); `anthill version` → 0.16.0. |
| U4 | after U3 | Swap the plugin. `~/.claude/settings.json`: delete `extraKnownMarketplaces."anthill-claude"` and `enabledPlugins."anthill-claude@anthill-claude"`; add `extraKnownMarketplaces.anthill = {"source": {"source": "directory", "path": "E:\\Dev\\frameworks\\anthill"}}` and `enabledPlugins."anthill@anthill": true` (or the `/plugin` commands of B6 step 2 with `marketplace add E:\Dev\frameworks\anthill`). In WSL's Claude Code: `/plugin marketplace add Dwight-D/anthill`, `/plugin install anthill@anthill`. |
| U5 | right after U4, before invoking any skill here | In `E:\Dev\frameworks\anthill`: `anthill migrate`, `anthill doctor`, `git commit -m "Migrate Anthill to the plugin model (anthill 0.16.0)"`, push (wave 9's first step; a worker may do it instead in a fresh session). |
| U6 | after U5 | Live checks in a new session here: `/anthill:supervisor` is listed; no bare duplicates of the framework skills; an `anthill:coder` agent launches with `anthill:autonomous` preloaded; with `anthill` temporarily renamed off PATH, the SessionStart warning appears (shown to you and the model); `anthill supervise --dry-run test` prints `/anthill:supervisor test`. |
| U7 | after U6 | Answer the open decisions in B8 for spark and battlehounds; then wave 9 proceeds for them. |

## B8. Decisions this spec could not settle

1. **Consumer locations and modes.** Paths of the spark and battlehounds
   checkouts (spark presumably `~/code/spark` in WSL), whether each uses
   plugin mode (default) or project copies, and whether a worker may push the
   migration commit in those repositories.
2. **`metadata` frontmatter acceptance.** Not verified that Claude Code and
   `claude plugin validate` accept `metadata.anthill-install` in plugin
   skills. Wave 2 verifies and applies the stated fallback.
3. **SessionStart `startup` matcher and `systemMessage` display.** Only the
   `compact` matcher and plain stdout are proven in this plugin. U6 verifies;
   if `systemMessage` is not displayed, the hook prints the line as plain
   stdout instead.
4. **Leading `/anthill:supervisor` in a CLI-argument prompt** resolving the
   plugin skill in `claude --remote-control "<prompt>"` is unverified (§2.2
   item 4). U6 verifies through a real `anthill supervise` launch.
5. **Version number.** The first shared version is `0.16.0` (above both
   the CLI's 0.8.0 and the plugin's 0.15.0, so neither goes backwards). A
   different number (e.g. `1.0.0`) is the user's call before wave 8.
6. **`anthill-fw/README.md`** — kept as the framework-concepts doc or folded
   into the root README: left to wave 7's worker, who states the choice.
7. **Backlog housekeeping** — `ANT-16`/`ANT-17` (sync conflict detection,
   retired skills) are resolved by waves 3–4 (`sync` retires; `skills
   remove` deletes retired copies); `ANT-6`/`ANT-26` are inputs to wave 6.
   The supervisor closes or re-scopes them; this spec does not.

## B9. Wave table

| Wave | Backlog item title | Implementation files (main) | Tests | Path | Checkout | Needs |
|---|---|---|---|---|---|---|
| 0 | Merge fw, CLI, plugin and harness histories into Dwight-D/anthill | git history; `.gitignore`, `.gitattributes`, `.githooks/`, `.github/`, root README/BOOTSTRAP links | build/test of each component; tree-equality checks | trivial | staging `E:\Dev\frameworks\anthill-mono` + `_mono-tmp`, then main (cut-over) | U1 |
| 1 | Root Go module, layout and embedded assets | `go.mod`, `go.sum`, `assets.go`, all `anthill-cli/**/*.go` imports, `internal/bootstrap/{embed,payload}.go`, moves to `anthill-claude/skills/` and `anthill-fw/template/`, CI, root CHANGELOG, harness config | `assets_test.go`, dot-mapping unit test, full existing Go suite, node suite | tested | main | 0 |
| 2 | Rename the plugin to `anthill`; qualified skill references | `plugin.json`, root `marketplace.json`, `task-loop.js`, `agents/*`, `now-pane.tsx`, `spark-nodes.tsx`, `types/index.d.ts`, `supervisor-compact.mjs`, `skills/*/SKILL.md`, plugin README/specs | `agents.spec.mjs`, `task-loop.spec.mjs`, new `skills.spec.mjs`, Go suite | tested | main | 1 |
| 3 | `anthill init` installs the template; scaffold and sync retire | `internal/bootstrap/*`, `legacy/`, `internal/cli/{lifecycle,bootstrap,root}.go`, template text, delete `skills/sync`, CLI_SPEC | `test/init_template_test.go` (from scaffold_test), init/doctor/bootstrap/version e2e updates, legacy unit tests; deletes sync/version_ref tests | tested | main | 2 |
| 4 | Project-copy skills (`anthill skills`) and `anthill migrate` | `internal/skills/`, `internal/cli/{skills,migrate}.go`, doctor checks, CLI_SPEC | render unit tests, skills/migrate/doctor e2e | tested | main | 3 |
| 5 | `anthill lock` and `anthill supervise` | `internal/lock/`, `internal/cli/{lock,supervise}.go`, delete template `tools/`, `autonomous`/`supervisor` skill text, CLI_SPEC | lock unit tests, lock/supervise e2e | tested | main | 4 |
| 6 | One version, one release, CI, CLI version-check hook | `internal/version/`, `tools/release.ps1`, `.claude/skills/release/`, delete `release-plugin` and `anthill-cli/tools/release.ps1`, `ci.yml`, `hooks.json`, `cli-version.mjs` | `version_test.go`, `cli-version.spec.mjs`, release `-DryRun` | tested | main | 5 |
| 7 | Docs and agent instructions for the monorepo | root README/BOOTSTRAP/CHANGELOG/CLAUDE.md, `anthill-fw/*` docs, `anthill-cli` docs/CLAUDE.md, harness prose | link check (manual) | trivial | main | 6 |
| 8 | Release v0.16.0; archive anthill-cli and anthill-claude | release run; pointer READMEs; `gh repo archive` | release gates; proxy install | trivial | main, then premono cli and claude checkouts | 7 |
| 9 | Migrate consumers to the plugin model | consumer `.claude/skills/`, `tools/`, `.anthill/framework.md`, harness refs | `anthill doctor` per consumer | trivial | each consumer checkout (this repo first) | 8, U3–U5, U7 for spark/battlehounds |
