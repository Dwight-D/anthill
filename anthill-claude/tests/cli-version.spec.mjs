// Run: node --test tests/
// Spawns hooks/scripts/cli-version.mjs with a stub `anthill` binary on PATH.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = join(HERE, '..', 'hooks', 'scripts', 'cli-version.mjs')
const HOOKS = join(HERE, '..', 'hooks', 'hooks.json')
const PLUGIN_VERSION = '1.2.3'

// A fake plugin root whose plugin.json carries PLUGIN_VERSION.
function pluginRoot() {
  const root = mkdtempSync(join(tmpdir(), 'cli version plugin '))
  mkdirSync(join(root, '.claude-plugin'), { recursive: true })
  writeFileSync(join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'anthill', version: PLUGIN_VERSION }))
  return root
}

function project(withAnthill = true) {
  const root = mkdtempSync(join(tmpdir(), 'cli version project '))
  if (withAnthill) mkdirSync(join(root, '.anthill'), { recursive: true })
  return root
}

// A bin dir holding an `anthill` stub that prints `stdout` (or sleeps `sleepMs`) and exits `code`.
function stubBin({ stdout = '', code = 0, sleepMs = 0 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cli version bin '))
  const js = join(dir, 'stub.js')
  writeFileSync(js, `
const out = ${JSON.stringify(stdout)}
const finish = () => { process.stdout.write(out); process.exit(${code}) }
${sleepMs ? `setTimeout(finish, ${sleepMs})` : 'finish()'}
`)
  if (process.platform === 'win32') {
    writeFileSync(join(dir, 'anthill.cmd'), `@echo off\r\n"${process.execPath}" "${js}" %*\r\n`)
  } else {
    const sh = join(dir, 'anthill')
    writeFileSync(sh, `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`)
    chmodSync(sh, 0o755)
  }
  return dir
}

function run({ proj, bin, plugin = pluginRoot() }) {
  const env = { ...process.env, CLAUDE_PROJECT_DIR: proj, CLAUDE_PLUGIN_ROOT: plugin }
  // Only the stub dir (and the system dirs cmd.exe needs) on PATH: the real anthill must not be found.
  const sys = process.platform === 'win32' ? [join(process.env.SystemRoot || 'C:\\Windows', 'System32')] : ['/bin', '/usr/bin']
  env.PATH = [bin, ...sys].filter(Boolean).join(delimiter)
  env.Path = env.PATH
  return spawnSync(process.execPath, [SCRIPT], { env, encoding: 'utf8', cwd: proj, input: '' })
}

const versionJson = (v) => JSON.stringify({ version: v }) + '\n'

function assertWarning(r, { cli } = {}) {
  assert.equal(r.status, 0)
  const out = JSON.parse(r.stdout)
  assert.equal(typeof out.systemMessage, 'string')
  assert.match(out.systemMessage, new RegExp(`plugin ${PLUGIN_VERSION.replaceAll('.', '\\.')}`))
  assert.match(out.systemMessage, new RegExp(`go install github\\.com/Dwight-D/anthill/anthill-cli/cmd/anthill@v${PLUGIN_VERSION.replaceAll('.', '\\.')}`))
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart')
  assert.equal(out.hookSpecificOutput.additionalContext, out.systemMessage)
  if (cli) assert.match(out.systemMessage, new RegExp(`installed anthill CLI is ${cli.replaceAll('.', '\\.')}`))
  else assert.match(out.systemMessage, /not on PATH/)
}

function assertSilent(r) {
  assert.equal(r.status, 0)
  assert.equal(r.stdout, '')
}

test('CLI missing warns with the JSON shape', () => {
  const empty = mkdtempSync(join(tmpdir(), 'cli version empty '))
  assertWarning(run({ proj: project(), bin: empty }))
})

test('CLI older than the plugin warns and names the installed version', () => {
  assertWarning(run({ proj: project(), bin: stubBin({ stdout: versionJson('1.2.2') }) }), { cli: '1.2.2' })
})

test('numeric comparison: 1.10.0 is not older than 1.2.3', () => {
  assertSilent(run({ proj: project(), bin: stubBin({ stdout: versionJson('1.10.0') }) }))
})

test('numeric comparison: 0.99.99 is older than 1.2.3', () => {
  assertWarning(run({ proj: project(), bin: stubBin({ stdout: versionJson('0.99.99') }) }), { cli: '0.99.99' })
})

test('CLI equal to the plugin is silent', () => {
  assertSilent(run({ proj: project(), bin: stubBin({ stdout: versionJson(PLUGIN_VERSION) }) }))
})

test('CLI newer than the plugin is silent', () => {
  assertSilent(run({ proj: project(), bin: stubBin({ stdout: versionJson('2.0.0') }) }))
})

test('garbage CLI output is silent', () => {
  assertSilent(run({ proj: project(), bin: stubBin({ stdout: 'not json at all' }) }))
  assertSilent(run({ proj: project(), bin: stubBin({ stdout: JSON.stringify({ version: 'banana' }) }) }))
})

test('failing CLI is silent', () => {
  assertSilent(run({ proj: project(), bin: stubBin({ stdout: '', code: 3 }) }))
})

test('CLI that hangs past the 5 s timeout is silent and the hook still exits 0', () => {
  const r = run({ proj: project(), bin: stubBin({ stdout: versionJson('0.0.1'), sleepMs: 15000 }) })
  assertSilent(r)
})

test('project without .anthill/ is silent even when the CLI is missing', () => {
  const empty = mkdtempSync(join(tmpdir(), 'cli version empty '))
  assertSilent(run({ proj: project(false), bin: empty }))
})

test('project without .anthill/ is silent when the CLI is older', () => {
  assertSilent(run({ proj: project(false), bin: stubBin({ stdout: versionJson('0.0.1') }) }))
})

test('.anthill/ is found by walking up from a subdirectory', () => {
  const proj = project()
  const sub = join(proj, 'a', 'b')
  mkdirSync(sub, { recursive: true })
  const empty = mkdtempSync(join(tmpdir(), 'cli version empty '))
  assertWarning(run({ proj: sub, bin: empty }))
})

test('hooks.json registers cli-version.mjs on SessionStart startup with timeout 10', () => {
  const hooks = JSON.parse(readFileSync(HOOKS, 'utf8')).hooks.SessionStart
  const entry = hooks.find((h) => h.matcher === 'startup')
  assert.ok(entry, 'SessionStart startup entry')
  const cmd = entry.hooks.find((h) => /cli-version\.mjs/.test(h.command))
  assert.ok(cmd, 'cli-version.mjs command')
  assert.equal(cmd.type, 'command')
  assert.equal(cmd.timeout, 10)
  assert.match(cmd.command, /\|\| true$/)
})
