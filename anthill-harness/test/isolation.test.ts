import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const SDK = '@anthropic-ai/claude-agent-sdk';

interface SrcFile {
  /** Path relative to src/, with forward slashes. */
  path: string;
  content: string;
}

function importSpecifiers(content: string): string[] {
  const out: string[] = [];
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) for (const m of content.matchAll(re)) out.push(m[1]!);
  return out;
}

/** Resolve a relative specifier to a src-relative path without extension; undefined for packages. */
function resolveLocal(file: string, spec: string): string | undefined {
  if (!spec.startsWith('.')) return undefined;
  const abs = resolve(SRC, dirname(file), spec);
  return relative(SRC, abs).split(sep).join('/').replace(/\.(ts|js|mjs)$/, '');
}

export function checkIsolation(files: SrcFile[]): string[] {
  const violations: string[] = [];
  for (const f of files) {
    const inCore = f.path.startsWith('core/');
    const inProviders = f.path.startsWith('providers/');
    const inClaude = f.path.startsWith('providers/claude/');
    for (const spec of importSpecifiers(f.content)) {
      if (spec === SDK || spec.startsWith(SDK + '/')) {
        if (!inClaude) violations.push(`${f.path}: imports ${spec} outside src/providers/claude/`);
      }
      if (inCore && spec.startsWith('@anthropic-ai/')) {
        violations.push(`${f.path}: core imports ${spec}`);
      }
      const local = resolveLocal(f.path, spec);
      if (local === undefined) continue;
      if (inCore && (local === 'providers' || local.startsWith('providers/'))) {
        violations.push(`${f.path}: core imports ${local}`);
      }
      if (inProviders && local.startsWith('core/') && local !== 'core/provider' && local !== 'core/tokens') {
        violations.push(`${f.path}: provider imports ${local} (only core/provider and core/tokens allowed)`);
      }
    }
  }
  return violations;
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(ts|mts|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

function loadSrc(): SrcFile[] {
  return walk(SRC).map((p) => ({
    path: relative(SRC, p).split(sep).join('/'),
    content: readFileSync(p, 'utf8'),
  }));
}

test('src tree satisfies the import rules (spec section 3)', () => {
  const files = loadSrc();
  assert.ok(files.length > 0);
  assert.deepEqual(checkIsolation(files), []);
});

test('rule check: SDK import outside providers/claude is a violation', () => {
  const bad = (path: string) =>
    checkIsolation([{ path, content: `import { query } from '${SDK}';\n` }]);
  assert.equal(bad('core/engine/x.ts').length > 0, true);
  assert.equal(bad('app.ts').length > 0, true);
  assert.equal(bad('providers/fake/fake-provider.ts').length > 0, true);
  assert.equal(bad('config.ts').length > 0, true);
});

test('rule check: SDK import inside providers/claude is allowed', () => {
  const v = checkIsolation([
    { path: 'providers/claude/options.ts', content: `import { query } from '${SDK}';\n` },
  ]);
  assert.deepEqual(v, []);
});

test('rule check: dynamic import and require of the SDK are detected', () => {
  assert.ok(checkIsolation([{ path: 'app.ts', content: `const m = await import('${SDK}');` }]).length > 0);
  assert.ok(checkIsolation([{ path: 'app.ts', content: `const m = require('${SDK}');` }]).length > 0);
  assert.ok(checkIsolation([{ path: 'app.ts', content: `import '${SDK}';` }]).length > 0);
});

test('rule check: core importing any @anthropic-ai package is a violation', () => {
  const v = checkIsolation([
    { path: 'core/tokens.ts', content: `import x from '@anthropic-ai/sdk';\n` },
  ]);
  assert.ok(v.length > 0);
});

test('rule check: core importing providers is a violation', () => {
  const v = checkIsolation([
    { path: 'core/engine/a.ts', content: `import { p } from '../../providers/fake/fake-provider.ts';\n` },
  ]);
  assert.ok(v.length > 0);
});

test('rule check: providers may import only core/provider and core/tokens', () => {
  const ok = checkIsolation([
    {
      path: 'providers/fake/fake-provider.ts',
      content: `import type { AgentProvider } from '../../core/provider.ts';\nimport { estimateTokens } from '../../core/tokens.ts';\n`,
    },
  ]);
  assert.deepEqual(ok, []);
  const bad = checkIsolation([
    {
      path: 'providers/fake/fake-provider.ts',
      content: `import { Sequence } from '../../core/ids.ts';\n`,
    },
  ]);
  assert.ok(bad.length > 0);
});

test('rule check: composition root may import everything', () => {
  const v = checkIsolation([
    {
      path: 'app.ts',
      content: `import { Sequence } from './core/ids.ts';\nimport { p } from './providers/claude/claude-provider.ts';\n`,
    },
  ]);
  assert.deepEqual(v, []);
});

// ---------------------------------------------------------------- openai provider (ANT-128)

/**
 * The OpenAI rules (spec section 3): only src/providers/openai/ names an `@openai/` package (in an
 * import or any string), and a provider directory never imports another provider's directory.
 */
export function checkProviderIsolation(files: SrcFile[]): string[] {
  const violations: string[] = [];
  const providerDir = (p: string): string | undefined => /^providers\/([^/]+)\//.exec(p)?.[1];
  for (const f of files) {
    const inOpenAI = f.path.startsWith('providers/openai/');
    if (!inOpenAI && f.content.includes('@openai/')) violations.push(`${f.path}: names @openai/ outside src/providers/openai/`);
    const own = providerDir(f.path);
    for (const spec of importSpecifiers(f.content)) {
      if (!inOpenAI && spec.startsWith('@openai/')) violations.push(`${f.path}: imports ${spec} outside src/providers/openai/`);
      const local = resolveLocal(f.path, spec);
      if (local === undefined || own === undefined) continue;
      const target = providerDir(local);
      if (target !== undefined && target !== own) violations.push(`${f.path}: provider ${own} imports ${local}`);
    }
  }
  return violations;
}

test('src tree satisfies the provider rules (only providers/openai names @openai; providers do not import each other)', () => {
  const files = loadSrc();
  assert.ok(files.some((f) => f.path.startsWith('providers/openai/')), 'the openai provider exists');
  assert.deepEqual(checkProviderIsolation(files), []);
  assert.deepEqual(checkIsolation(files), []);
});

test('rule check: an @openai/ import or string outside providers/openai is a violation', () => {
  const bad = (path: string, content: string) => checkProviderIsolation([{ path, content }]);
  assert.ok(bad('core/engine/x.ts', `import x from '@openai/codex';\n`).length > 0);
  assert.ok(bad('app.ts', `const m = await import('@openai/codex');`).length > 0);
  assert.ok(bad('providers/claude/options.ts', `const p = require.resolve('@openai/codex/package.json');`).length > 0);
  assert.ok(bad('config.ts', `const pkg = '@openai/codex';\n`).length > 0);
  assert.ok(bad('providers/fake/fake-provider.ts', `import '@openai/codex';\n`).length > 0);
});

test('rule check: @openai/ inside providers/openai is allowed', () => {
  assert.deepEqual(
    checkProviderIsolation([{ path: 'providers/openai/transport.ts', content: `const pkg = require.resolve('@openai/codex/package.json');\n` }]),
    [],
  );
});

test('rule check: providers/openai importing providers/claude is a violation, and the reverse', () => {
  assert.ok(
    checkProviderIsolation([{ path: 'providers/openai/mapping.ts', content: `import { foldPrompt } from '../claude/claude-provider.ts';\n` }]).length > 0,
  );
  assert.ok(
    checkProviderIsolation([{ path: 'providers/claude/options.ts', content: `import { x } from '../openai/mapping.ts';\n` }]).length > 0,
  );
  assert.deepEqual(
    checkProviderIsolation([
      {
        path: 'providers/openai/openai-provider.ts',
        content: `import { mapUsage } from './mapping.ts';\nimport type { AgentProvider } from '../../core/provider.ts';\n`,
      },
    ]),
    [],
  );
  // the composition point providers/index.ts may name both
  assert.deepEqual(
    checkProviderIsolation([
      { path: 'providers/index.ts', content: `await import('./openai/openai-provider.ts');\nawait import('./claude/claude-provider.ts');\n` },
    ]),
    [],
  );
});
