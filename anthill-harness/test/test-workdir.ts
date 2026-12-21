// A writable stand-in workdir for store tests: createRunStore writes <workdir>/.harness/.gitignore
// when the run directory is not under a .harness directory, and '/w' is not creatable on macOS/Linux.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const TEST_WORKDIR = mkdtempSync(join(tmpdir(), 'harness-test-w-')).replace(/\\/g, '/');
