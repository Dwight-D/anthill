const USAGE = `anthill-harness <command>

Commands:
  run <goal|file> [--workdir <dir>] [--config <file>]   drive a goal to done
  status <run-id> [--json]                               show a run
  resume <run-id> [--answer <text>]                      resume a run
`;

process.stdout.write(USAGE);
