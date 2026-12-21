// Runs the live tests (test/live/*.live.test.ts) with HARNESS_LIVE=1; works in PowerShell and POSIX shells.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dir = join(root, 'test', 'live');
let files: string[] = [];
try {
  files = readdirSync(dir)
    .filter((f) => f.endsWith('.live.test.ts'))
    .map((f) => join('test', 'live', f));
} catch {
  // no live directory yet
}
if (files.length === 0) {
  console.error('no live tests found in test/live');
  process.exit(1);
}
const env = { ...process.env, HARNESS_LIVE: '1' };
delete env.ANTHROPIC_API_KEY;
const r = spawnSync(process.execPath, ['--import', 'tsx', '--test', '--test-concurrency=1', ...files], {
  cwd: root,
  env,
  stdio: 'inherit',
});
process.exit(r.status ?? 1);
