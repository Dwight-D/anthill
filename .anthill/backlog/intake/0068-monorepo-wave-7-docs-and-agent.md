---
title: 'Monorepo wave 7: Docs and agent instructions for the monorepo'
value: Part of moving Anthill into one monorepo with plugin-installed skills and a CLI init/fallback install step.
status: new
dispatch: proposed
priority: normal
reporter: supervisor
research: none
spec: docs/specs/monorepo-plugin-install.md
test: [manual]
created-at: "2026-12-19T00:09:04Z"
---

## Description
Wave 7 of the monorepo + plugin-installed-skills mission (user mission 2026-12-19). Scope, commands, files, tests and acceptance checks are specified in docs/specs/monorepo-plugin-install.md section B5 Wave 7; dependencies per its wave table B9. Execute exactly that section; the spec is the contract.

## Acceptance
- Every relative link in the edited files resolves; the check used (`lychee --offline` or a grep-and-test-path loop) and its output are recorded in the work directory.
- `grep -rn "anthill sync\|anthill scaffold\|anthill-claude@anthill-claude\|Dwight-D/anthill-cli"` over the edited files hits only the CHANGELOG migration section.
- Root README.md, BOOTSTRAP.md, anthill-fw/INSTALLATION.md, the three CLAUDE.md files, anthill-cli README and docs, the harness prose and the root CHANGELOG 0.16.0 entry cover the content listed in spec B5 Wave 7; the report states whether anthill-fw/README.md was kept or folded.
- G-go passes at the root (docs embedded in the CLI still build).

## Triage

## Plan

## Evidence

## Log
- 2026-12-19T00:09:04Z new by worker:f1f8d80a
- 2026-12-19T00:09:05Z reporter: worker → supervisor
- 2026-12-19T01:40:36Z attach spec docs/specs/monorepo-plugin-install.md by worker:f1f8d80a
- 2026-12-19T01:40:36Z plan research=none test=manual acceptance by worker:f1f8d80a
