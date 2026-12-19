---
title: 'Backlog item keys: PREFIX-N ids (ANT-74) with file-based allocation'
summary: Sequential PREFIX-N item keys (ANT-74) become the id; files 0074-<slug>.md; file-based allocation (scan + sequence high-water mark + exclusive create); migrate v2→v3 with former-id; validate/doctor duplicate-key check; renumber verb.
value: 'Items are referred to by 48-char slugs that nothing recognises as anthill ids; a short self-describing key (ANT-74) is typeable, unambiguous next to Spark/GitHub #N, and lets the Claude plugin and other tools spot and act on item mentions. Proposal with options and plugin mockup: .anthill/supervisor/scratchpad/2026-11-17-item-keys-and-plugin-surface.md. Schema change: user-gated.'
workstream: cli
status: done
dispatch: approved
disposition: design
priority: high
reporter: supervisor
change-type: contract-edit
risk: behavior-change
verify: go build ./... and go test ./... green in anthill-cli; new allocates ANT-N keys; show resolves key, bare number and former-id; migrate converts this installation's items; validate flags a duplicate key
source: supervisor session 2026-11-17, proposal 2026-11-17-item-keys-and-plugin-surface.md
created-at: "2026-11-17T13:18:51Z"
triaged-at: "2026-11-17T13:47:51Z"
claimed-at: "2026-11-17T13:55:51Z"
claimed-by: cli-keys
session: 38acdb2e-2f54-4bd2-a2e8-29b22a9eec0f
delivered-at: "2026-11-17T14:38:44Z"
closed-at: "2026-11-17T14:39:19Z"
former-id: backlog-item-keys-prefix-n-ids-ant-74-with-file
---

## Description

## Acceptance

## Triage
User approved 2026-11-17 the recommendation in .anthill/supervisor/scratchpad/2026-11-17-item-keys-and-plugin-surface.md (K1 ANT-74, K2 key as id, K3 escalations later, K4 read-only pane, K5 prompt-side deferred). Spec: anthill-cli/docs/ITEM_KEYS_SPEC.md.

## Evidence
**2026-11-17T14:38:44Z** — cli-keys
Branch anthill-cli `item-keys`, pushed to origin; head c8a2c1da420be15f658322ca4562a4268f7bae15 (commits 32150e9 core, a29d2c4 allocation/sequence fixes, 279bf73 tests + migrate-v2 fixture, c8a2c1d docs/CHANGELOG). No version bump; internal/bootstrap/template and TemplateRef untouched.

Spec sections covered (docs/ITEM_KEYS_SPEC.md): §1 (Key, ParseKey/ParseRef, accepted input, exit 2 on malformed, numeric ordering), §2.1 (NNNN-<slug>.md, 40-char slug, sequence file, filename-form), §2.2 (scan + sequence + O_EXCL create, retry, exit 5 after 20), §3.1 (Find choke point by glob/former-id, canonical it.ID at every echo site, former-id frontmatter), §3.2 (key-prefix, KeyPrefix(), stampFrontmatterKey, CurrentSchema=3, init writes schema 3 + key-prefix and fills the <PREFIX> placeholder), §3.3 (renumber, migrate --key-prefix, validate/doctor rules key-prefix-missing/invalid, filename-form, id-unique by number, former-id-unique; TUI Backlog title column), §3.4 (session link/list --item and escalation raise --item through Find), §3.5 (v2→v3 pass chained after v1→v2: created-at order, rename, former-id, Log line, sequence, stamps, ledger + escalation rewrites, dry-run listing, idempotent), §3.6 (tests + docs), plus the coordinator addendum (placeholder counts as missing; init/--force replaces it).

go build ./... exit 0; go vet ./... clean; gofmt clean. go test ./... exit 0:
  ok internal/backlog 0.937s · ok internal/bootstrap · ok internal/cli 1.744s · ok internal/escalation · ok internal/mdfile · ok internal/tui 1.051s · ok internal/version · ok test 76.314s

Fresh-tree check (freshly built binary, temp dir):
  anthill init --key-prefix TST   → initialized … key-prefix TST
  backlog new --title "First thing"  → created TST-1 / TST-1
  backlog new --title "Second thing" → created TST-2 / TST-2
  backlog show 2 --no-body    → id: TST-2  title: Second thing
  backlog show tst-2 --no-body → id: TST-2  title: Second thing
  backlog close --remove TST-2 → closed TST-2 (remove)
  backlog new --title Third    → created TST-3 / TST-3
  ls intake → 0001-first-thing.md 0003-third.md; sequence = 3

migrate --dry-run --key-prefix TST on a copy of test/testdata/migrate-v2 (exit 0):
  doctor-don-t-warn-on-pristine-runtime-seed-files → TST-1 … framework-item-keys-ant-74-in-skills-templates → TST-9 (nine lines, created-at then old-id order)
  rewrite sessions/abcd1234-sess.json: item framework-item-keys-… → TST-9
  rewrite escalations/2026-11-17-should-panels-wrap.md: item tui-text-wrap-in-panels → TST-4
  would migrate 9 item(s), 0 already on schema 3, 0 skipped; would stamp schema: 3, key-prefix: TST
After the real run, a second `migrate --dry-run`: no lines; "would migrate 0 item(s), 9 already on schema 3, 0 skipped".

validate with 0003-*.md in both intake/ and cli/ plus intake/loose-slug.md (exit 3):
  TST-3: id-unique: number 3 appears in multiple dirs: intake, cli
  loose-slug.md: filename-form: item file in intake/ is not NNNN-<slug>.md

Docs: BACKLOG_V2_SPEC §1.1 title row (+ former-id row), §1.3, §6.1, §6.6, §9; CLI_INTERFACE_SPEC §4 and Q7; CHANGELOG "Unreleased" entry with the consumer action. ITEM_KEYS_SPEC untouched.

Calls made where the spec is silent (none amend the contract):
- `new` on a tree holding items under schema 0/1/2 exits 6 (needs migrate) instead of mixing slug and key files; on an item-less tree it stamps schema 3 + key-prefix whatever schema line it carries (the vendored template still ships schema 2 until the re-vendor; TestNewOnFreshTreeStampsSchema relies on this and will need the init step once the template ships the <PREFIX> placeholder).
- close --remove and prune bump `sequence` with the freed number before deleting (spec names only `new` as the writer); hand-filed items are therefore never reused either.
- An all-digit string is never a former id (it is a number).
- `session list --item` resolves the reference and falls back to a literal match when it does not resolve, so records of removed items stay listable.
- `former-id` is exposed in show --json / --fields (phase 3's pane reads it); FieldNames gains it.
- ParseKey accepts key/number; former ids are carried by ParseRef (same accepted-input rules, two functions).
- The stray-file rule keeps its non-.md meaning; a slug-named .md is `filename-form`.
- stampFrontmatterKey appends a new key before the closing fence (replaces in place when present).

## Log
- 2026-11-17T13:18:51Z new by worker:38acdb2e
- 2026-11-17T13:47:51Z triage → cli by worker:38acdb2e
- 2026-11-17T13:47:51Z approve by worker:38acdb2e
- 2026-11-17T13:55:51Z claim (forced) by cli-keys (session 38acdb2e…)
- 2026-11-17T14:38:44Z deliver by cli-keys
- 2026-11-17T14:39:19Z close --done by worker:38acdb2e: Verified on c8a2c1d: go build + go test ./... green; fresh-tree, migrate dry-run idempotency, validate duplicate/stray evidence in item; merged to main
- 2026-11-17T14:45:08Z migrate schema 2 → 3 by anthill: backlog-item-keys-prefix-n-ids-ant-74-with-file → ANT-7
