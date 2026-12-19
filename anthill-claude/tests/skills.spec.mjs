// Run: node --test tests/   Spec: docs/specs/monorepo-plugin-install.md A3, A4, B5 Wave 2
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'

const SKILLS = new URL('../skills/', import.meta.url)
const AGENTS = new URL('../agents/', import.meta.url)
const WORKFLOWS = new URL('../workflows/', import.meta.url)

// `sync` is retired in a later wave and carries no install metadata.
const RETIRING = new Set(['sync'])
const skillNames = readdirSync(SKILLS, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()
const agentNames = readdirSync(AGENTS).filter(f => f.endsWith('.md')).map(f => f.replace(/\.md$/, ''))
const workflowNames = readdirSync(WORKFLOWS).filter(f => f.endsWith('.js')).map(f => f.replace(/\.js$/, ''))
const checked = skillNames.filter(n => !RETIRING.has(n))

const read = url => readFileSync(url, 'utf8').replace(/\r\n/g, '\n')
const skillText = n => read(new URL(`${n}/SKILL.md`, SKILLS))
const frontmatter = text => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/)
  assert.ok(m, 'frontmatter present')
  return m[1]
}

test('twelve skills besides sync exist', () => {
  assert.equal(checked.length, 12)
})

for (const n of checked) {
  test(`${n}: metadata.anthill-install is project or plugin-only`, () => {
    const fm = frontmatter(skillText(n))
    const m = fm.match(/^metadata:\s*\n((?:[ \t]+.*\n?)+)/m)
    assert.ok(m, 'metadata block present')
    const k = m[1].match(/^[ \t]+anthill-install:\s*(\S+)\s*$/m)
    assert.ok(k, 'metadata.anthill-install present')
    assert.ok(['project', 'plugin-only'].includes(k[1]), `value ${k[1]}`)
  })
}

test('explore and worker-explore are plugin-only; the others are project', () => {
  for (const n of checked) {
    const fm = frontmatter(skillText(n))
    const want = ['explore', 'worker-explore'].includes(n) ? 'plugin-only' : 'project'
    assert.match(fm, new RegExp(`^[ \\t]+anthill-install:\\s*${want}\\s*$`, 'm'), n)
  }
})

test('no bare slash invocation of a plugin skill (must be /anthill:<skill>)', () => {
  const names = checked.join('|')
  const bare = new RegExp(`(^|[\\s(\`"'\\[])/(${names})(?![\\w-])`, 'gm')
  const hits = []
  for (const n of checked) {
    const text = skillText(n)
    for (const m of text.matchAll(bare)) hits.push(`${n}: ${m[0].trim()}`)
  }
  assert.deepEqual(hits, [])
})

test('every anthill:<x> token names a skill, an agent file or a workflow file', () => {
  const known = new Set([...skillNames, ...agentNames, ...workflowNames])
  const bad = []
  const texts = [
    ...checked.map(n => [`skills/${n}`, skillText(n)]),
    ...agentNames.map(n => [`agents/${n}`, read(new URL(`${n}.md`, AGENTS))]),
  ]
  for (const [src, text] of texts) {
    for (const m of text.matchAll(/(?<![\w-])anthill:([a-z0-9-]+)/g)) {
      if (!known.has(m[1])) bad.push(`${src}: ${m[0]}`)
    }
  }
  assert.deepEqual(bad, [])
})

test('agent skills entries are anthill:-qualified or external (xlsx)', () => {
  for (const n of agentNames) {
    const fm = read(new URL(`${n}.md`, AGENTS)).match(/^---\n([\s\S]*?)\n---\n/)[1].split('\n')
    const i = fm.findIndex(l => /^skills:\s*$/.test(l))
    if (i < 0) continue
    for (const l of fm.slice(i + 1)) {
      const item = l.match(/^\s+-\s+(.*)$/)
      if (!item) break
      const v = item[1].trim()
      if (v === 'xlsx') continue
      assert.match(v, /^anthill:[a-z0-9-]+$/, `${n}: ${v}`)
      assert.ok(existsSync(new URL(`${v.slice('anthill:'.length)}/SKILL.md`, SKILLS)), `${n}: ${v} is a plugin skill`)
    }
  }
})

test('plugin manifest is named anthill', () => {
  const p = JSON.parse(read(new URL('../.claude-plugin/plugin.json', import.meta.url)))
  assert.equal(p.name, 'anthill')
})
