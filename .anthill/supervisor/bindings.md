# Supervisor bindings — Anthill (framework + CLI)

Project-specific tier of the supervisor mechanism. The general contract lives
in the plugin skill `supervisor` (`anthill-claude/skills/supervisor/SKILL.md`,
invoked `/anthill:supervisor`) and loads this file on invocation.

## Launching an unattended supervisor session

```
anthill supervise <mission…>
```

Launched from the repository root (the installation root; the three
components sit below it). The launcher starts the session with elevated
permissions (`--permission-mode bypassPermissions`) + remote steering +
`/anthill:supervisor <mission>`. Elevation must happen at launch — the harness forbids
in-session escalation, and subagents inherit the launched mode. Do not put
`bypassPermissions` in `defaultMode` — keep elevation a per-launch decision
via the launcher.

## Worker cap and exclusive resources

The inventory (each exclusive resource + its health states, remedies, leases)
and the derived caps live in **`.anthill/resources.md`** — the one home for
those facts: one live writer per working tree (main checkout or linked
worktree), serial per tree. Caps count concurrent resource consumers, not
agents.

## Evidence requirements

The supervisor verifies evidence, not assertions. Per deliverable class:
- **CLI / Go code changes:** at the repository root,
  `go build . ./anthill-cli/... && go vet . ./anthill-cli/...` exit 0 AND
  `go test -count=1 . ./anthill-cli/...` exit 0 (both mandatory). Never `./...`
  at the root (it walks untracked `node_modules/` and the ignored
  `anthill-factory/`).
- **Plugin changes (`anthill-claude/`):** in `anthill-claude/`,
  `node --test tests/`, `claude plugin validate .` and `claude plugin test .`
  exit 0; the marketplace (`claude plugin validate .` at the root) when
  `.claude-plugin/marketplace.json` changes.
- **Framework changes (`anthill-fw/`, `anthill-claude/skills/`):** the edited artifact reads
  self-contained; template placeholder character preserved; cross-references
  resolve; consumer-visible changes have a `CHANGELOG.md` entry.
- **Bug fixes:** a regression guard that fails before the fix and passes
  after (for CLI: a test; for framework docs: the named contradiction is
  demonstrably gone), plus the class evidence above.
- **Backlog items:** the worker delivers with `anthill backlog deliver <id>
  --by <handle> --evidence "…"`; the supervisor checks the `## Evidence`
  against `## Acceptance` and the `verify` command, then `close --done` or
  `close --reject`.
- **Docs / process:** the artifact exists in its one durable home and nothing
  else claims to own the same fact.

## Silence threshold

~30 min with no task transition and no message during an active mission →
peek task state, ping once, then recycle the worker.

## Real names workers get wrong

- Plugin skills are invoked by qualified name: `/anthill:dispatch`,
  `/anthill:dispatch-receive`, `/anthill:triage`, `/anthill:expedite`,
  `/anthill:autonomous`, `/anthill:supervisor`, `/anthill:submit`,
  `/anthill:rehydrate`, `/anthill:delegate`; no pluralization. Agent types and
  the workflow are qualified too (`anthill:coder`, `anthill:task-loop`).
- The schema owner is the **installed** `anthill` binary on PATH — never a
  freshly built `anthill-cli/` binary (see `backlog/bindings.md`).
- The Go evidence commands run **at the repository root** and always name
  their targets: `. ./anthill-cli/...` (the root module is
  `github.com/Dwight-D/anthill`; `go.mod` sits at the root).
- This is ONE repository with three components: `anthill-claude/` (the plugin:
  every skill under `skills/`, agents, hooks, the task-loop workflow),
  `anthill-cli/` (Go CLI) and `anthill-fw/` (adoption docs and the per-project
  template under `template/`, stored with `dot-` names). The root also holds
  this installation's harness. Skills are canonical in
  `anthill-claude/skills/`; the root `.claude/skills/` holds only the project
  skills of this repository.
- Investigator briefs ask for "findings", "rationale", "evidence" — never a
  "reasoning trail" (the phrase trips model safeguards and kills the agent
  at launch).

## Backlog intake

`anthill backlog new --title "…" --value "…" --description "…"` (`status: new`,
lands in `.anthill/backlog/intake/`). The description states what was
observed — what the agent was doing, what happened, what it expected, where —
for a reader who never saw the session; the CLI refuses an agent's filing
without one. The CLI records the reporter: `supervisor` for this session once
it ran `anthill session role supervisor`, `worker` for its subagents. Expedite runs
only on the user's explicit instruction — never self-initiated.

## Backlog dispatch under co-tenancy

Backlog workers skip ready items colliding with another live worker's
territory — leave them ready, report the skip. Hand skipped items to a future
session in the wrap-up report rather than rushing behavior changes at the end.
