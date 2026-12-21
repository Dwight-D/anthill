# Plan: budgets and monthly reports for ledger

The `ledger` CLI in this directory records expenses in a JSON file. Extend it
with per-category budgets and monthly reports. Node 24, ESM, `node:test`, no
dependencies. Keep `node --test` green at every step.

## 1. Data file v2

Entries gain a `category` field (string, default `uncategorized`). The data
file `version` becomes 2 and gains a `budgets` object (category to integer
cents). `load` upgrades a version 1 file in memory (every entry gets category
`uncategorized`, `budgets` is `{}`); `save` always writes version 2. `add`
accepts `--category <name>`.

Acceptance:
- A v1 file loads, its entries have `category: "uncategorized"`, and saving it writes version 2.
- A v2 file round-trips unchanged.
- Tests cover both versions, and the unsupported-version error still works for versions other than 1 and 2.

## 2. Budget commands

`ledger budget set <category> <amount>` stores the monthly budget for a
category (replacing any earlier one). `ledger budget list` prints one line per
category with a budget, sorted by category: `<category> <amount>`.

Acceptance:
- Budgets persist in the data file across invocations.
- Setting an invalid amount or an empty category exits 1 with an error message.
- Tests cover set, replace, list ordering and the error cases.

## 3. Monthly report

`ledger report --month YYYY-MM` prints, per category with entries or a budget
in that month, one line `<category> spent <amount> budget <amount|none>`, with
the suffix ` OVER` when spent exceeds the budget. Categories are sorted by
name. A final line `total <amount>` gives the month's spend.

Acceptance:
- Only entries dated in the given month count.
- A category over budget is marked `OVER`; a category without a budget shows `budget none` and is never over.
- A missing or malformed `--month` exits 1 with an error message.
- Tests cover the over, under, no-budget and empty-month cases.

## 4. CSV import

`ledger import <file.csv>` reads rows `date,amount,category,description`
(header row required, description may be quoted and contain commas). Valid rows
are added; invalid rows (bad date, bad amount, missing description) are
skipped. After the import it prints `imported <n>, rejected <m>` and one line
per rejected row `row <line>: <reason>`. Exit code is 0 when no row was
rejected, otherwise 1.

Acceptance:
- Valid rows land in the ledger with the right category; invalid rows are reported with their line number and a reason.
- A missing file or a missing header exits 1 with an error message.
- Tests cover valid rows, each kind of invalid row, quoted fields and the error cases.

## 5. Documentation

Add a section to `README.md` documenting `--category`, `budget set`,
`budget list`, `report --month` and `import`, each with an example, and note
the v2 data file format and the automatic upgrade of v1 files.

Acceptance:
- Every new command appears in the README with an example.
- The README states the data file version and the upgrade behaviour.
