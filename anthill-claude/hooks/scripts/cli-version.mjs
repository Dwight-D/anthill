#!/usr/bin/env node
// SessionStart (startup) hook: warns when the anthill CLI is missing or older
// than this plugin. Silent outside an Anthill project, when the CLI is equal
// or newer, or on any failure. Always exits 0.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function findProjectRoot(start) {
  let dir = resolve(start)
  for (;;) {
    if (existsSync(join(dir, '.anthill'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

// Finds `anthill` on PATH. On Windows a .cmd/.bat shim needs cmd.exe; an
// .exe runs directly. Elsewhere the OS resolves the bare name.
function resolveAnthill() {
  if (process.platform !== 'win32') return { file: 'anthill', prefix: [] }
  const exts = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
  for (const dir of (process.env.PATH || process.env.Path || '').split(delimiter)) {
    if (!dir) continue
    for (const ext of exts) {
      const candidate = join(dir, `anthill${ext.toLowerCase()}`)
      if (!existsSync(candidate)) continue
      if (/\.(cmd|bat)$/i.test(ext)) {
        return { file: process.env.ComSpec || 'cmd.exe', prefix: ['/d', '/s', '/c'], script: candidate }
      }
      return { file: candidate, prefix: [] }
    }
  }
  return null
}

// Returns { version } | { missing: true } | { garbage: true }.
function cliVersion(cwd) {
  const bin = resolveAnthill()
  if (!bin) return { missing: true }
  const args = ['version', '--json']
  let argv = args
  let options = { cwd, encoding: 'utf8', timeout: 5000, windowsHide: true }
  if (bin.script) {
    const line = [bin.script, ...args].map(a => `"${a}"`).join(' ')
    argv = [...bin.prefix, `"${line}"`]
    options = { ...options, windowsVerbatimArguments: true }
  }
  const r = spawnSync(bin.file, argv, options)
  if (r.error) return r.error.code === 'ENOENT' ? { missing: true } : { garbage: true }
  if (r.status !== 0) return { garbage: true }
  try {
    const v = JSON.parse(r.stdout).version
    if (typeof v === 'string' && parseSemver(v)) return { version: v }
  } catch {
    // fall through
  }
  return { garbage: true }
}

function parseSemver(s) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(s).trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1
  return 0
}

function main() {
  const root = findProjectRoot(process.env.CLAUDE_PROJECT_DIR || process.cwd())
  if (!root) return
  const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const pluginVersion = JSON.parse(readFileSync(join(pluginRoot, '.claude-plugin', 'plugin.json'), 'utf8')).version
  const pv = parseSemver(pluginVersion)
  if (!pv) return
  const cli = cliVersion(root)
  if (cli.garbage) return
  const fix = `plugin ${pluginVersion} needs anthill ${pluginVersion} or newer: \`go install github.com/Dwight-D/anthill/anthill-cli/cmd/anthill@v${pluginVersion}\``
  let line
  if (cli.missing) {
    line = `Anthill: the anthill CLI is not on PATH; ${fix}`
  } else if (compare(parseSemver(cli.version), pv) < 0) {
    line = `Anthill: the installed anthill CLI is ${cli.version}; ${fix}`
  } else {
    return
  }
  process.stdout.write(JSON.stringify({
    systemMessage: line,
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: line },
  }))
}

try {
  main()
} catch {
  // never break the session
}
process.exitCode = 0
