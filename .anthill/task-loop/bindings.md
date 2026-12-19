# Task-loop bindings — Anthill (framework + CLI + plugin)

Read by the task loop's lead, implementer, test-writer and test-runner roles
(anthill-claude plugin). An item names the repo it lands in; the gate and
recipes are per repo. Commands run inside that repo's directory, never at
the parent root. The schema owner for `anthill backlog …` commands against
this installation is the installed `anthill` on PATH; code under change in
`anthill-cli/` is exercised with `go run ./cmd/anthill --root <scratch dir>`
on a scratch tree outside the repos.

## Build gate
- `anthill-cli/`: `go build ./... && go vet ./...`
- `anthill-claude/`: `claude plugin validate .`
- `anthill-fw/`: none (structured prose). The implementer's evidence is:
  cross-references resolve, template placeholders preserved, CHANGELOG entry
  for a consumer-visible change.

Run by: the implementer, after every change, until exit 0. Evidence: command,
exit code, last lines.

## Test compile gate
- `anthill-cli/`: `go vet ./...` and `gofmt -l .` printing nothing.
- `anthill-claude/`: `claude plugin validate .`

Run by: the test writer. Evidence: command, exit code.

## Test recipes
Modes without a section are not available: an item whose verify needs one is
blocked at plan.

### unit
- `anthill-cli/`: `go test -count=1 ./...`
  Arguments: the test writer names the tests it wrote; the runner still runs
  the whole suite.
- `anthill-claude/`: `node --test tests/` then `claude plugin test .`
  Arguments: none; both run in full.

Lease: the repo's checkout (`.anthill/resources.md`).

## Exclusive-resource leases
Each repo checkout is one exclusive resource: one live writer per checkout,
stages on one checkout run serially. A lease that cannot be taken within
10 min → the stage returns blocked (environment).

## Branch and commit policy
Commit conventions: path-scoped commits prefixed `<KEY>:`; keep each file's
existing line endings; no push, no merge (the controller merges after
closing the item).
Default placement: `branch` named `task-loop-<KEY>` in the item's repo,
created from `main` by the controller before launch. Roles never switch
branches; they verify the placement given in their prompt.

## Evidence by role
- Build gate — implementer. API summary — implementer.
- Tests compile — test writer.
- Tests pass — test runner only (test-report.md).
- Delivery — the last working agent: the test runner on the tested path
  (only on a pass), the implementer on the trivial path. It copies these
  sections into evidence.md and adds nothing; the implementer never delivers
  an item whose verify calls for tests.
