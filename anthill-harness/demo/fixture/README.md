# ledger

A small command-line expense ledger. Entries are stored in a JSON file
(`ledger.json` in the current directory, or the path in `LEDGER_FILE`).

## Commands

    node src/cli.js add <amount> <description> [--date YYYY-MM-DD]
    node src/cli.js list
    node src/cli.js total

`add` records an expense (amount in decimal currency units, e.g. `12.50`).
`list` prints one line per entry. `total` prints the sum of all entries.

## Tests

    npm test
