import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePlan, planBackground, planCharter } from '../src/core/engine/plan-charter.ts';

const P = '/run/r1/input.md';

test('parsePlan: title, opening paragraph, sections in order, items tagged with their section', () => {
  const plan = parsePlan(
    [
      '# Plan: Widgets',
      '',
      'Build the widget',
      'across two lines.',
      '',
      'Second paragraph is not the opening.',
      '',
      '## 1. Parser',
      '',
      'Text.',
      '',
      'Acceptance:',
      '- parses empty input',
      '- rejects junk',
      '',
      '## 2. Docs',
      '',
      'No criteria here.',
    ].join('\n'),
  );
  assert.equal(plan.title, 'Plan: Widgets');
  assert.equal(plan.opening, 'Build the widget across two lines.');
  assert.deepEqual(
    plan.sections.map((s) => s.heading),
    ['1. Parser', '2. Docs'],
  );
  assert.deepEqual(plan.sections[0]!.acceptance, ['parses empty input', 'rejects junk']);
  assert.deepEqual(plan.sections[1]!.acceptance, []);
  assert.deepEqual(plan.items, [
    { section: '1. Parser', text: 'parses empty input' },
    { section: '1. Parser', text: 'rejects junk' },
  ]);
});

test('parsePlan: bold marker, star and numbered bullets, wrapped continuation lines', () => {
  const plan = parsePlan(
    ['# T', '', '## S', '', '**Acceptance:**', '* first item', '  continues here', '* second', '', '## N', '', 'Acceptance:', '1. one', '2) two'].join('\n'),
  );
  assert.deepEqual(
    plan.items.map((i) => [i.section, i.text]),
    [
      ['S', 'first item continues here'],
      ['S', 'second'],
      ['N', 'one'],
      ['N', 'two'],
    ],
  );
});

test('parsePlan: a ## Acceptance section is a section of its own and its items carry that tag', () => {
  const plan = parsePlan(['# T', '', 'Intro.', '', '## Work', '', 'Do it.', '', '## Acceptance', '', '- it works', '- it is documented'].join('\n'));
  assert.deepEqual(plan.items, [
    { section: 'Acceptance', text: 'it works' },
    { section: 'Acceptance', text: 'it is documented' },
  ]);
});

test('parsePlan: a ### Acceptance subsection feeds the enclosing section', () => {
  const plan = parsePlan(['# T', '', '## Work', '', '### Acceptance', '- a', '- b', '', '### Notes', '- not an item'].join('\n'));
  assert.deepEqual(plan.items, [
    { section: 'Work', text: 'a' },
    { section: 'Work', text: 'b' },
  ]);
  assert.deepEqual(plan.sections.map((s) => s.heading), ['Work']);
});

test('parsePlan: no acceptance gives no items; planCharter is undefined', () => {
  const plan = parsePlan('# My Plan\n\nbody text\n\n## One\n\n- a bullet\n- another\n');
  assert.deepEqual(plan.items, []);
  assert.equal(planCharter(plan, P), undefined);
});

test('parsePlan: a marker with an empty list counts as none', () => {
  const plan = parsePlan('# T\n\n## S\n\nAcceptance:\n\nSome later paragraph.\n\n- not acceptance\n');
  assert.deepEqual(plan.items, []);
  assert.equal(planCharter(plan, P), undefined);
});

test('parsePlan: a list ends at a non-indented non-item line', () => {
  const plan = parsePlan('# T\n\n## S\n\nAcceptance:\n- a\n- b\n\nTrailing paragraph.\n- c\n');
  assert.deepEqual(plan.items.map((i) => i.text), ['a', 'b']);
});

test('parsePlan: headings, markers and list items inside fenced code are ignored', () => {
  const plan = parsePlan(
    ['# T', '', '## Real', '', '```md', '## Fake', 'Acceptance:', '- fake item', '```', '', 'Acceptance:', '- real item', '', '~~~', '## Also fake', '~~~'].join('\n'),
  );
  assert.deepEqual(plan.sections.map((s) => s.heading), ['Real']);
  assert.deepEqual(plan.items, [{ section: 'Real', text: 'real item' }]);
});

test('parsePlan: CRLF line endings and a UTF-8 BOM parse like LF', () => {
  const lf = '# T\n\nOpen.\n\n## S\n\nAcceptance:\n- a\n- b\n';
  const crlf = '\uFEFF' + lf.replace(/\n/g, '\r\n');
  assert.deepEqual(parsePlan(crlf), parsePlan(lf));
  assert.equal(parsePlan(crlf).title, 'T');
  assert.deepEqual(parsePlan(crlf).items.map((i) => i.text), ['a', 'b']);
});

test('parsePlan: items before any section are tagged with the title, else Plan', () => {
  assert.deepEqual(parsePlan('# Title\n\nAcceptance:\n- x\n').items, [{ section: 'Title', text: 'x' }]);
  assert.deepEqual(parsePlan('Acceptance:\n- x\n').items, [{ section: 'Plan', text: 'x' }]);
});

test('parsePlan: no title and no opening', () => {
  const plan = parsePlan('## S\n\nAcceptance:\n- x\n');
  assert.equal(plan.title, undefined);
  assert.equal(plan.opening, '');
});

test('planCharter: intent, criteria, values and scope shape', () => {
  const plan = parsePlan(
    ['# Plan: Widgets', '', 'Build the widget.', '', '## 1. Parser', '', 'Acceptance:', '- parses', '', '## 2. Docs', '', 'Words only.'].join('\n'),
  );
  const c = planCharter(plan, P)!;
  assert.equal(c.intent, 'Plan: Widgets\n\nBuild the widget.');
  assert.deepEqual(c.criteria, ['[1. Parser] parses']);
  assert.deepEqual(c.values, [
    `The plan file ${P} is the specification: each section's text defines its deliverable, and the run is done when every acceptance item holds.`,
  ]);
  assert.equal(c.scope, '- 1. Parser\n- 2. Docs (no acceptance items)');
  assert.equal(c.baseline, undefined);
});

test('planCharter: level-2 Acceptance sections are left out of the scope; scope omitted when nothing remains', () => {
  const c = planCharter(parsePlan('# T\n\n## Work\n\nText.\n\n## Acceptance\n\n- ok\n'), P)!;
  assert.equal(c.scope, '- Work (no acceptance items)');
  const d = planCharter(parsePlan('# T\n\n## Acceptance\n\n- ok\n'), P)!;
  assert.equal(d.scope, undefined);
});

test('planCharter: no title and no opening gives the default intent', () => {
  const c = planCharter(parsePlan('## S\n\nAcceptance:\n- x\n'), P)!;
  assert.equal(c.intent, `Drive the plan in ${P} to done.`);
});

test('planCharter: no size cap, every item is kept', () => {
  const items = Array.from({ length: 200 }, (_, i) => `- item number ${i} ${'x'.repeat(100)}`);
  const c = planCharter(parsePlan(`# T\n\n## S\n\nAcceptance:\n${items.join('\n')}\n`), P)!;
  assert.equal(c.criteria.length, 200);
});

test('planBackground: exact text with a trailing newline', () => {
  assert.equal(
    planBackground(P),
    `No background survey ran: the harness took the goal definition from the plan file ${P} (charter.mode auto). The root frame surveys the project itself: it reads the plan file and the code the plan names before working.\n`,
  );
});

test('demo/PLAN.md: 15 criteria, every acceptance line present verbatim in exactly one, tags 1..5', () => {
  const text = readFileSync(new URL('../demo/PLAN.md', import.meta.url), 'utf8');
  const c = planCharter(parsePlan(text), P)!;
  assert.equal(c.criteria.length, 15);

  const lines = text.split(/\r?\n/);
  const expected: string[] = [];
  let inList = false;
  for (const l of lines) {
    if (/^Acceptance:\s*$/.test(l)) inList = true;
    else if (inList && /^- /.test(l)) expected.push(l.slice(2).trim());
    else if (inList && l.trim() === '') inList = false;
  }
  assert.equal(expected.length, 15);
  for (const e of expected) {
    assert.equal(c.criteria.filter((k) => k.endsWith(`] ${e}`)).length, 1, e);
  }
  const tags = new Set(c.criteria.map((k) => /^\[([^\]]*)\]/.exec(k)![1]));
  assert.deepEqual(
    [...tags],
    ['1. Data file v2', '2. Budget commands', '3. Monthly report', '4. CSV import', '5. Documentation'],
  );
  assert.match(c.intent, /^Plan: budgets and monthly reports for ledger/);
});
