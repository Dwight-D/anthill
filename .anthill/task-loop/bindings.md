# Task-loop bindings — Anthill (framework + CLI + plugin)

Read by the task loop's lead, implementer, test-writer and test-runner roles
(anthill plugin). The repository is one checkout holding the plugin
(`anthill-claude/`), the CLI (`anthill-cli/`) and the framework
(`anthill-fw/`); an item's gates run from the repository root (Go) or from
`anthill-claude/` (plugin). The schema owner for `anthill backlog …` commands
against this installation is the installed `anthill` on PATH; code under
change in `anthill-cli/` is exercised with `go run ./anthill-cli/cmd/anthill
--root <scratch dir>` on a scratch tree outside the repository. Go commands
always name their targets (`. ./anthill-cli/...`), never `./...` at the root.

## Build gate
- Go (root): `go build . ./anthill-cli/... && go vet . ./anthill-cli/... &&
  test -z "$(gofmt -l assets.go anthill-cli)"`
- `anthill-claude/`: `for f in hooks/scripts/*.mjs; do node --check "$f" || exit 1; done
  && claude plugin validate .` (syntax check of the hook scripts;
  `workflows/*.js` are not checked, task-loop.js uses a top-level return)
- `anthill-harness/` (TypeScript, Node 24): `npm run typecheck` in
  `anthill-harness/` (after `npm install` when `package.json` changed).
- `anthill-fw/`: none (structured prose). The implementer's evidence is:
  cross-references resolve, template placeholders preserved, CHANGELOG entry
  for a consumer-visible change.

Run by: the implementer, after every change, until exit 0. Evidence: command,
exit code, last lines.

## Test compile gate
- Go (root): `go vet . ./anthill-cli/...` and `gofmt -l assets.go anthill-cli`
  printing nothing.
- `anthill-claude/`: `claude plugin validate .`
- `anthill-harness/`: `npm run typecheck`

Run by: the test writer. Evidence: command, exit code.

## Test recipes
Modes without a section are not available: an item whose verify needs one is
blocked at plan.

### unit
- Go (root): `go test -count=1 . ./anthill-cli/...`
  Arguments: the test writer names the tests it wrote; the runner still runs
  the whole suite.
- `anthill-claude/`: `node --test tests/` then `claude plugin test .`
  Arguments: none; both run in full.
- `anthill-harness/`: `PATH="$HOME/.local/node/current/bin:$PATH" npm test`
  (Node 24 is required; the prefix puts it first where the default `node` is
  older, and is harmless where the directory does not exist; deterministic, fake provider; no model
  calls). Arguments: none; runs in full. Live tests (`HARNESS_LIVE=1
  npm run test:live`) run only when the item's acceptance names them.

Lease: the repository checkout (`.anthill/resources.md`).

## Exclusive-resource leases
The repository checkout is one exclusive resource: one live writer, stages on
it run serially (a linked worktree is a second resource). A lease that cannot
be taken within 10 min → the stage returns blocked (environment).

## Branch and commit policy
Commit conventions: path-scoped commits prefixed `<KEY>:`; keep each file's
existing line endings; no push, no merge (the controller merges after
closing the item).
Default placement: `branch` named `task-loop-<KEY>`, created from `main` by
the controller before launch. Roles never switch branches; they verify the
placement given in their prompt.

## Evidence by role
- Build gate — implementer. API summary — implementer.
- Tests compile — test writer.
- Tests pass — test runner only (test-report.md).
- Delivery — the last working agent: the test runner on the tested path
  (only on a pass), the implementer on the trivial path. It copies these
  sections into evidence.md and adds nothing; the implementer never delivers
  an item whose verify calls for tests.
