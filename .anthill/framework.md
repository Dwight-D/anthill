# Anthill — framework provenance & sync state

This installation's sync state against the upstream Anthill repository. The
upgrade procedure (INSTALLATION.md "Sync downstream") reads the
`synced-through` ref below.

## This installation

- **Role:** consumer copy — with a twist: this install coordinates work ON the
  framework and its CLI (the sibling checkouts `anthill-fw/` and
  `anthill-cli/`). The framework's canonical texts live in
  `anthill-fw/.claude/skills/`; this parent's `.claude/skills/` are still a
  consumer copy bound by the never-locally-edit rule. A gap felt here is fixed
  in `anthill-fw/` as a `framework` backlog item, then reaches this install
  through the normal release → CLI re-embed → `anthill sync` path.
- **Framework source:** the upstream Anthill repository
  (https://github.com/Dwight-D/anthill) — the framework's source of truth,
  developed in the local checkout `anthill-fw/`.
- **synced-through:** 4bfc1febef3b2f51ecc68f7fc11851ae1a260517 (installed 2026-11-30)
- **installed-with:** `anthill 0.0.5`. `anthill doctor` compares the
  general-tier skills against this ref to detect local divergence;
  `anthill sync` re-copies changed skills verbatim and bumps
  `synced-through`.

## Two-tier discipline (how this installation stays upgradeable)

The split is by **ownership**, not by directory: some files are authored
upstream and must never diverge (they follow `sync`); the rest are yours to
adapt (`sync` never touches them).

- **Upstream-owned (follows `sync`)** — reconciled byte-identical to upstream on
  every sync, restored on `--force`:
  - the `.claude/skills/` orchestration skills (`supervisor`, `autonomous`,
    `triage`, `submit`, `dispatch`, `dispatch-loop`, `dispatch-receive`,
    `expedite`, `escalate`, `wake-up`, `rehydrate`, `sync`), and
  - the **framework-invariant** files: the `.anthill/` reference READMEs, the
    supervisor brief template, and the `tools/` launchers.

  **Never locally edit an upstream-owned file** — divergence across
  installations is the failure mode the split exists to prevent. Upgrading =
  replacing these files.
- **Project-owned (yours; `sync` never touches)** — the adaptation config
  (`backlog/bindings.md`, `workstreams.md`, `autonomy.md`, `resources.md`,
  `supervisor/bindings.md`, this `framework.md`) and runtime state
  (`backlog/CHANGELOG.md`, `escalations/LOG.md`, `decisions.md`,
  `supervisor/agenda.md`). These arrive once at `scaffold` and are refused (left
  as-is) on any re-scaffold. (The `autonomous` skill's per-project inputs live
  in `autonomy.md`, project-owned config the skill loads at invocation — filling
  it in is not a skill edit.)

## Flag upstream, don't fork

A gap or finding about the framework *itself* is filed upstream to the Anthill
repository (an issue or PR) — never fixed by editing a local skill. If you need
a mitigation NOW, put it in `.anthill/` config and name it in the upstream
report so the maintainer can supersede it.

**Open framework gaps (filed upstream):**

- **[Dwight-D/anthill#3](https://github.com/Dwight-D/anthill/issues/3)** —
  requests a machine-readable per-file *sync-class* schema in the payload so
  the CLI stops hardcoding which files are synced / structural / seed /
  derived / derive-source, and asks to split the blended `framework.md` and
  `backlog/bindings.md` into synced + derived parts. Mitigation until then:
  the CLI hardcodes the classification (`frameworkInvariantFiles` allowlist
  and the `createBlocklistPath` skip-list in `internal/bootstrap`).

## Sync downstream (periodically)

Compare `synced-through` above against the upstream Anthill repository's latest
release. For each newer release, apply its consumer action (usually: re-copy the
named upstream-owned files verbatim, or re-derive a named binding), then bump
`synced-through`. `anthill sync` automates the upstream-owned re-copy (skills +
framework-invariant files) and the bump; project-owned bindings are re-derived
by hand when a release calls for it.

## Sync log (framework changes applied here)

- 2026-08-14 — installed via `anthill scaffold` (CLI 0.0.5) at ref 8fa21a2,
  into the parent directory holding the `anthill-fw` and `anthill-cli`
  checkouts. Supersedes the installation that lived inside `anthill-cli/`
  (same ref); its runtime history (agenda directives, backlog changelog) was
  migrated here and the old install removed. `.anthill/` derived for the
  two-repo layout: product workstreams `framework` + `cli`, two-checkout
  resource inventory (cap 2, serial per repo / parallel across repos),
  `anthill` CLI bound as schema owner.
- 2026-08-14 — synced to ref 17a0ea2 (CLI re-embed, locally built 0.0.5).
  Added the `rehydrate` skill (twelfth): supervisor session handoff via a
  task-board snapshot at `.anthill/supervisor/board.md`, resumed
  automatically by `supervisor` on invocation. Re-copied the rewritten
  `wake-up`, `supervisor`, `dispatch-loop` (concision pass, yield-by-cause,
  no destructive orphan recovery, missing control flag reads as `run`), the
  updated `autonomous` (branch discipline deferred to project config) and
  `submit`, the brief template (resolved reply handle,
  durable-state-before-signal), and the dispatch/README.
