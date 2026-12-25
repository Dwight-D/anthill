// Anthill run inspector: plain ES module, no build step. All data enters the page through textContent.
const NS = 'http://www.w3.org/2000/svg';

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') for (const [dk, dv] of Object.entries(v)) el.dataset[dk] = dv;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, kids);
  return el;
}
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', v);
    else el.setAttribute(k, String(v));
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids.flat()) {
    if (k === undefined || k === null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

const fmtDur = (sec) => {
  sec = Math.max(0, Math.round(sec));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`;
};
const usd = (n) => `$${Number(n || 0).toFixed(2)}`;
const cut = (t, n) => (t && t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t || '');
const shortText = (t, n = 110) => {
  const m = /^(.*?)(?:[.;:!?]\s|\s[—–]\s|\s-\s|$)/.exec((t || '').replace(/\s+/g, ' ').trim());
  return cut(m && m[1] ? m[1] : (t || ''), n);
};

// ---- state in the URL hash: run=<key>&frame=<id>&at=<ts>
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  return { run: p.get('run') || '', frame: p.get('frame') || '', at: p.get('at') || '' };
}
function setHash(patch) {
  const cur = { ...readHash(), ...patch };
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
  location.hash = p.toString();
}

async function api(name, params = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '' && v !== null) q.set(k, String(v));
  const r = await fetch(`/api/${name}?${q}`);
  const body = await r.json();
  if (!r.ok) throw new Error(body?.error?.message || `HTTP ${r.status}`);
  return body;
}

let runs = [];
let view = null;
let fetchedAt = Date.now();
let detail = null; // { frame, data }
let es = null;
let esRun = '';
let timer = null;

const $ = (id) => document.getElementById(id);

async function loadRuns() {
  runs = (await api('list_runs')).runs;
}

async function refresh(keepDetail = true) {
  const st = readHash();
  if (!st.run) {
    if (runs.length === 0) await loadRuns();
    const pick = runs.find((r) => r.live) || runs[0];
    if (!pick) {
      $('strip').replaceChildren(h('div', { class: 'empty' }, 'No runs found under the runs root.'));
      return;
    }
    location.replace(`#run=${encodeURIComponent(pick.key)}`);
    return;
  }
  try {
    view = await api('view', { run: st.run, at: st.at });
    fetchedAt = Date.now();
    detail = null;
    const shown = shownFrame();
    if (shown) {
      try {
        detail = { frame: shown, data: await api('frame_detail', { run: st.run, frame: shown, history: true }) };
      } catch {
        detail = null;
      }
    }
  } catch (e) {
    $('strip').replaceChildren(h('div', { class: 'err' }, String(e.message)));
    return;
  }
  render();
  connect(st.run, view.run.live);
}

// ---- live stream
function connect(runKey, live) {
  if (esRun === runKey && es) return;
  if (es) es.close();
  es = null;
  esRun = runKey;
  if (!live) return;
  es = new EventSource(`/api/stream?run=${encodeURIComponent(runKey)}`);
  let t = null;
  const bump = () => {
    clearTimeout(t);
    t = setTimeout(() => refresh(), 1000);
  };
  es.addEventListener('harness', bump);
  es.addEventListener('end', () => {
    es.close();
    es = null;
    bump();
  });
}

// ---- render
/** The frame the detail panel shows: the one picked, else the one at work, else the deepest on the path. */
function shownFrame() {
  const st = readHash();
  if (st.frame) return st.frame;
  const w = view.path.find((l) => l.atWork) || view.path.at(-1);
  return w ? w.id : '';
}

function render() {
  renderStrip();
  renderTree();
  renderDetail();
  renderTimeStrip();
  renderSide();
}

function renderStrip() {
  const r = view.run;
  const sel = h('select', { onchange: (e) => setHash({ run: e.target.value, frame: '', at: '' }) },
    runs.map((x) => h('option', { value: x.key, selected: x.key === r.key }, `${x.name}  ${x.id.slice(0, 15)}  ${x.status}${x.live ? ' (live)' : ''}`)));
  const dotClass = r.live ? 'live' : r.status === 'done' ? 'done' : r.status === 'failed' ? 'bad' : '';
  const alerts = view.alerts.filter((a) => a.active);
  $('strip').replaceChildren(
    h('div', { class: 'strip-row' },
      h('span', { class: 'name' }, r.name),
      sel,
      h('span', null, h('span', { class: `dot ${dotClass}` }), r.status, r.live ? ' (live)' : '', r.note ? ` · ${r.note}` : ''),
      h('span', { class: 'tick', dataset: { base: r.elapsedSeconds, live: r.live ? '1' : '' } }, fmtDur(r.elapsedSeconds)),
      h('span', null, `${usd(r.spentUsd)}${r.budgetUsd !== null ? ` of $${r.budgetUsd}` : ''}`, h('span', { class: 'dim' }, ' at configured prices')),
      h('span', null, `${r.frames} frames`),
      h('span', null, `depth ${r.depth} of ${r.maxDepth}`),
      view.pathSource === 'at' ? h('button', { onclick: () => setHash({ at: '' }) }, `path as of ${readHash().at.slice(11, 19)} · back to now`) : null),
    h('div', { class: 'strip-row' }, h('span', { class: 'goal', title: r.goal }, r.goalLine || cut(r.goal, 160))),
    alerts.length || r.missing.length
      ? h('div', { class: 'strip-row' },
          alerts.map((a) => h('span', { class: 'chip alert', onclick: () => a.frame && select(a.frame) }, `${a.rule} ${a.frame || a.scope} · ${a.value}/${a.threshold}`)),
          r.missing.length ? h('span', { class: 'dim', title: r.missing.join('\n') }, `${r.missing.length} part(s) not recorded in this run`) : null)
      : '',
  );
}

function select(id) {
  setHash({ frame: readHash().frame === id ? '' : id });
}

function rowChips(l) {
  return l.row.map((b) => h('span', { class: `chip ${b.standing}${l.taking === b.name ? ' taking' : ''}`, title: b.why },
    l.taking === b.name ? '→ ' : '', b.name));
}

function graphNode(id) {
  const walk = (n) => (n.id === id ? n : n.children.reduce((f, k) => f || walk(k), null));
  return view.tree ? walk(view.tree) : null;
}

/** The head of the detail panel: from the path level when the frame is on the path (it has the live activity), else from the frame record. */
function frameHead(id, d) {
  const l = view.path.find((x) => x.id === id);
  const g = graphNode(id);
  const f = d ? d.frame : {};
  const lv = l || {
    id, label: d ? d.label : (g ? g.label : id), status: f.status || (g && g.status) || '',
    want: (f.state && f.state.want) || (f.descent && f.descent.for) || '', wantSource: f.state && f.state.want ? 'state' : 'descent',
    bar: (f.state && f.state.bar) || (f.descent && f.descent.bar) || '',
    row: ((f.state && f.state.row) || []).map((b) => ({ name: b.name, why: b.why, standing: b.standing })),
    stateVersion: f.state ? f.state.version : undefined, openSeconds: g ? g.openSeconds : 0, usdTotal: g ? g.usdTotal : 0,
    descentsSent: d ? d.children.length : 0, descentsAnswered: d ? d.children.filter((k) => k.answer).length : 0,
  };
  const a = lv.activity;
  return [
    h('div', { class: 'head' },
      h('span', { class: 'id' }, lv.id),
      h('span', { class: 'bet' }, lv.label),
      lv.atWork ? h('span', { class: 'mark' }, 'at work') : null,
      h('span', { class: 'dim' }, lv.status),
      readHash().frame === id ? h('button', { class: 'close', onclick: () => setHash({ frame: '' }) }, 'close') : h('span', { class: 'dim auto' }, lv.atWork ? 'the frame at work · pick a node to see another' : 'pick a node to see another')),
    lv.want ? h('div', { class: 'want' }, lv.wantSource === 'state' ? lv.want : h('span', { class: 'dim' }, `${lv.wantSource === 'descent' ? 'sent for: ' : ''}${lv.want}`)) : null,
    lv.bar ? h('div', { class: 'bar' }, lv.bar) : null,
    lv.row.length ? h('div', null, rowChips(lv)) : null,
    a && lv.atWork ? doing(a) : null,
    lv.trial ? rivals(lv.trial) : null,
    h('div', { class: 'quiet' }, [
      lv.stateVersion ? `v${lv.stateVersion}` : 'no state',
      `open ${fmtDur(lv.openSeconds)}`,
      `${usd(lv.usdTotal)} subtree`,
      `${lv.descentsSent} sent / ${lv.descentsAnswered} answered`,
    ].join(' · ')),
  ];
}

function renderDetail() {
  const id = view.tree || view.path.length ? shownFrame() : '';
  if (!id) return $('detail').replaceChildren();
  const d = detail && detail.frame === id ? detail.data : null;
  $('detail').replaceChildren(h('div', { class: 'card selected' }, frameHead(id, d), d ? detailView(d) : h('div', { class: 'dim' }, 'no detail for this frame')));
}

// ---- the tree: every frame, each descent a child on the row below its parent
const NW = 184, NH = 106, GX = 14, GY = 40, PAD = 12;

function layoutTree(root) {
  const out = [];
  let slot = 0;
  const place = (n, depth) => {
    const kids = n.children.map((k) => place(k, depth + 1));
    const x = kids.length ? (kids[0].x + kids.at(-1).x) / 2 : slot++ * (NW + GX);
    const p = { n, x, y: depth * (NH + GY), depth, kids };
    out.push(p);
    return p;
  };
  const top = place(root, 0);
  return { top, all: out, width: Math.max(1, slot) * (NW + GX) - GX, height: (Math.max(...out.map((p) => p.depth)) + 1) * (NH + GY) - GY };
}

function shapeLine(all) {
  const rows = new Map();
  for (const p of all) rows.set(p.depth, (rows.get(p.depth) || 0) + 1);
  const senders = all.filter((p) => p.kids.length);
  const single = senders.filter((p) => p.kids.length === 1).length;
  const mean = senders.length ? all.reduce((a, p) => a + p.kids.length, 0) / senders.length : 0;
  return [
    `${all.length} frames`, `${rows.size} rows deep`, `widest row ${Math.max(...rows.values())}`,
    senders.length ? `${senders.length} sent down, ${mean.toFixed(1)} each on average${single ? `, ${single} with one child` : ''}` : 'nothing sent down yet',
  ].join(' · ');
}

let treeScrolled = '';
function renderTree() {
  const box = $('tree');
  if (!view.tree) {
    box.replaceChildren(h('h3', null, 'Frames'), h('div', { class: 'empty' }, view.path.length ? 'This server sends no tree.' : 'No frames yet.'));
    return;
  }
  const prev = box.querySelector('.scroll');
  const keep = prev ? { left: prev.scrollLeft, top: prev.scrollTop } : null;
  const { all, width, height } = layoutTree(view.tree);
  const shown = shownFrame();
  const at = readHash().at;
  const W = width + PAD * 2, H = height + PAD * 2;
  const edges = s('svg', { class: 'edges', width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  const canvas = h('div', { class: 'canvas', style: `width:${W}px;height:${H}px` }, edges);
  for (const p of all) {
    const n = p.n;
    for (const k of p.kids) {
      const x1 = PAD + p.x + NW / 2, y1 = PAD + p.y + NH, x2 = PAD + k.x + NW / 2, y2 = PAD + k.y, my = Math.round(y1 + GY / 2);
      edges.append(s('path', { class: `edge${k.n.onPath ? ' onpath' : ''}${k.n.trial ? ' rival' : ''}`, d: `M${x1},${y1} V${my} H${x2} V${y2}` }));
    }
    const future = at && n.createdAt > at;
    const cls = ['node', `st-${n.status}`, n.atWork && 'atwork', n.onPath && 'onpath', shown === n.id && 'sel', future && 'future',
      n.betStanding === 'dead' && 'dead'].filter(Boolean).join(' ');
    const foot = [usd(n.usdTotal), fmtDur(n.openSeconds), n.ground || (n.atWork ? 'at work' : n.status)].join(' · ');
    canvas.append(h('div', {
      class: cls, style: `left:${PAD + p.x}px;top:${PAD + p.y}px;width:${NW}px;height:${NH}px`, dataset: { id: n.id },
      title: `${n.id} ${n.label}
${n.gist}${n.surprise ? `
surprise: ${n.surprise}` : ''}`,
      onclick: () => select(n.id),
    },
      h('div', { class: 'nt' }, h('span', { class: `dot ${n.atWork ? 'live' : n.status === 'done' ? 'done' : n.status === 'failed' ? 'bad' : ''}` }),
        h('span', { class: 'nid' }, n.id),
        n.trial ? h('span', { class: 'ntr' }, `◆ ${n.trial.index}/${n.trial.of}`) : null,
        n.surprise ? h('span', { class: 'nsur' }, '!') : null,
        n.children.length ? h('span', { class: 'nkids' }, `${n.children.length}↓`) : null),
      h('div', { class: 'nl' }, n.label),
      h('div', { class: 'ng' }, n.gist),
      h('div', { class: 'nf' }, foot)));
  }
  for (const e of [...edges.querySelectorAll('.onpath')]) edges.append(e); // the path on top
  const fit = localStorage.getItem('inspector.fit') === '1';
  const holder = h('div', { class: 'holder', style: `width:${W}px` }, canvas);
  const scroll = h('div', { class: `scroll${fit ? ' fit' : ''}` }, holder);
  const toggle = h('button', { class: 'fitbtn', onclick: () => { localStorage.setItem('inspector.fit', fit ? '0' : '1'); renderTree(); } }, fit ? 'actual size' : 'fit');
  box.replaceChildren(h('h3', null, 'Frames ', h('span', { class: 'shape' }, shapeLine(all)), toggle), scroll);
  if (fit) {
    const k = Math.min(1, (scroll.clientWidth - 2) / W);
    canvas.style.transform = `scale(${k})`;
    holder.style.width = `${W * k}px`;
    holder.style.height = `${H * k}px`;
    return;
  }
  if (keep && treeScrolled === view.run.key) {
    scroll.scrollLeft = keep.left;
    scroll.scrollTop = keep.top;
  } else {
    treeScrolled = view.run.key;
    const focus = all.find((p) => p.n.id === shown);
    if (focus) requestAnimationFrame(() => { scroll.scrollLeft = Math.max(0, PAD + focus.x + NW / 2 - scroll.clientWidth / 2); });
  }
}

function doing(a) {
  const last = a.recentTools.at(-1);
  const what = a.inFlight
    ? `${a.inFlight.name}: ${a.inFlight.summary || '(input not recorded in this run)'} · ${a.inFlight.seconds}s`
    : last ? `last ${last.name}: ${last.summary || '(input not recorded in this run)'}` : 'no tool call yet';
  return h('div', { class: 'doing' },
    h('div', null, what),
    h('div', { class: 'said' }, a.said ? `“${cut(a.said.text, 200)}”` : '(what it said is not recorded in this run)'),
    h('div', { class: 'dim' }, `idle `, h('span', { class: 'tick', dataset: { base: a.idleSeconds, live: '1' } }, fmtDur(a.idleSeconds)),
      a.stall ? ` · no return for ${fmtDur(a.stall.seconds)}` : '', a.throttled ? ' · throttled' : '', ` · cycle ${a.cycle}`),
    h('div', { class: 'ctxbar', title: `${a.context.tokens} of ${a.context.cap}` }, h('div', { style: `width:${Math.min(100, a.context.fraction * 100)}%` })));
}

function rivals(tr) {
  return h('div', null,
    h('div', { class: 'dim', style: 'margin-top:8px;font-size:12px' }, `trial ${tr.id} · ${usd(tr.usdTotal)}${tr.deliveredAt ? '' : ' · not delivered'}`),
    h('div', { class: 'rivals' }, tr.rivals.map((r) => h('div', { class: `rival${r.chosen ? ' chosen' : ''}`, onclick: (e) => { e.stopPropagation(); if (r.frame) select(r.frame); } },
      h('div', { class: 'rb' }, r.bet, r.chosen ? ' ✓ chosen' : ''),
      h('div', { class: 'dim' }, shortText(r.expect, 90)),
      h('div', { class: 'quiet' }, `${r.frame || '-'} · ${usd(r.usdTotal)} · ${fmtDur(r.wallSeconds)} · ${r.ground || r.status}`),
      r.surprise ? h('div', { class: 'sur' }, `surprise: ${shortText(r.surprise, 100)}`) : null,
      h('div', { class: 'st' }, `next state: `, h('span', { class: `chip ${r.nextStanding}` }, r.nextStanding || 'pending'))))));
}

function detailView(d) {
  const kids = [];
  const stop = (e) => e.stopPropagation();
  kids.push(h('h4', null, 'Opened for'));
  if (d.descent) {
    kids.push(h('div', null, h('b', null, d.descent.bet), d.descent.why ? ` — ${d.descent.why}` : ''));
    kids.push(h('div', { class: 'two' },
      h('div', null, h('div', { class: 'lab' }, 'for'), d.descent.for),
      h('div', null, h('div', { class: 'lab' }, 'expected'), d.descent.expect)));
  } else kids.push(h('div', { class: 'dim' }, 'the root frame: the goal'));
  if (d.versions && d.versions.length) {
    kids.push(h('h4', null, 'State versions'));
    for (const v of d.versions.slice().reverse()) {
      const df = v.diff || {};
      const bits = [
        df.wantChanged ? 'want changed' : '', df.barChanged ? 'bar changed' : '',
        ...(df.added || []).map((x) => `+ ${x}`), ...(df.dropped || []).map((x) => `− ${x}`),
        ...(df.moved || []).map((m) => `${m.name}: ${m.from} → ${m.to}`),
        ...(df.assumptionsAdded || []).map((x) => `+ assumption: ${cut(x, 60)}`),
      ].filter(Boolean);
      kids.push(h('div', { class: 'ver' },
        h('b', null, `v${v.version}`), h('span', { class: 'dim' }, ` ${v.at.slice(11, 19)}${v.restatedAfter.length ? ` · after ${v.restatedAfter.join(', ')}` : ''}`),
        bits.length ? h('div', null, bits.map((b) => h('span', { class: 'chip' }, b))) : h('span', { class: 'dim' }, ' no change'),
        v.diff && v.diff.pictureNew.length ? h('div', { class: 'dim' }, `new: ${v.diff.pictureNew.map((p) => cut(p, 140)).join(' / ')}`) : null));
    }
  }
  if (d.children.length) {
    kids.push(h('h4', null, 'Sent down: expected, and what came back'));
    for (const k of d.children) {
      kids.push(h('div', null, h('span', { class: 'id' }, k.frame), ' ', h('b', null, k.label), h('span', { class: 'dim' }, ` ${usd(k.usdTotal)} · ${fmtDur(k.wallSeconds)}`)));
      kids.push(h('div', { class: 'two' },
        h('div', null, h('div', { class: 'lab' }, 'expected'), k.descent ? cut(k.descent.expect, 400) : '-'),
        h('div', null, h('div', { class: 'lab' }, k.answer ? `came back · ${k.answer.ground}` : `status · ${k.status}`),
          k.answer ? k.answer.happened.map((x) => h('div', null, '• ', cut(x, 240))) : '',
          k.answer && k.answer.surprise ? h('div', { class: 'sur', style: 'color:var(--warn)' }, `surprise: ${cut(k.answer.surprise, 300)}`) : null)));
    }
  }
  if (d.answer && !d.children.length) {
    kids.push(h('h4', null, `Came back · ${d.answer.ground}`));
    d.answer.happened.forEach((x) => kids.push(h('div', null, '• ', x)));
    if (d.answer.surprise) kids.push(h('div', { style: 'color:var(--warn)' }, `surprise: ${d.answer.surprise}`));
  }
  const f = d.files;
  if (f.scratch.length || f.pointers.length || f.commit) kids.push(h('h4', null, 'Files'));
  const run = readHash().run;
  for (const sc of f.scratch) kids.push(scratchEntry(run, sc));
  for (const p of f.pointers) kids.push(h('div', { class: 'mono' }, `${p.kind}: ${p.text}${p.exists === false ? ' (missing)' : ''}`));
  if (f.commit) kids.push(h('div', { class: 'mono' }, `commit ${f.commit.sha.slice(0, 7)}${f.commit.files ? `: ${f.commit.files.join(', ')}` : ''}`));
  if (d.missing.length) kids.push(h('div', { class: 'note' }, d.missing.map((m) => `${m}. `)));
  return h('div', { class: 'detail', onclick: stop }, kids);
}

const IMG = /\.(png|jpe?g|gif|webp)$/i;
function scratchEntry(run, sc) {
  const box = h('div', { class: 'mono' }, `${sc.path}${sc.dir ? '/' : ''} (${sc.size})`);
  if (IMG.test(sc.path)) box.append(h('div', null, h('img', { src: `/api/raw?run=${encodeURIComponent(run)}&path=${encodeURIComponent(sc.path)}`, alt: sc.path, loading: 'lazy' })));
  else if (sc.dir) {
    api('read_file', { run, path: sc.path }).then((r) => {
      const imgs = (r.entries || []).filter((e) => !e.dir && IMG.test(e.name)).slice(0, 12);
      for (const e of imgs) box.append(h('img', { src: `/api/raw?run=${encodeURIComponent(run)}&path=${encodeURIComponent(`${sc.path}/${e.name}`)}`, alt: e.name, loading: 'lazy' }));
      const others = (r.entries || []).filter((e) => !IMG.test(e.name)).map((e) => e.name);
      if (others.length) box.append(h('div', { class: 'dim' }, others.join(', ')));
    }).catch(() => {});
  }
  return box;
}

// ---- time strip
function renderTimeStrip() {
  const ts = view.timestrip;
  const t0 = Date.parse(ts.start);
  const t1 = Math.max(Date.parse(ts.end), t0 + 1);
  const W = 1000, laneH = 16, top = 6;
  const x = (iso) => ((Date.parse(iso) - t0) / (t1 - t0)) * W;
  const lanes = ts.lanes.length;
  const barsH = top + lanes * laneH + 14;
  const costH = 46;
  const H = barsH + costH + 14;
  const selId = readHash().frame;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', height: H, onclick: (e) => {
    const r = svg.getBoundingClientRect();
    const t = new Date(t0 + ((e.clientX - r.left) / r.width) * (t1 - t0));
    setHash({ at: t.toISOString().replace(/\.\d{3}Z$/, 'Z') });
  } });
  ts.lanes.forEach((lane, li) => {
    for (const b of lane.bars) {
      const x0 = x(b.start);
      const x1 = b.end ? x(b.end) : W;
      svg.append(s('rect', { class: `bar${b.onPath ? ' onpath' : ''}${selId === b.frame ? ' sel' : ''}`, x: x0, y: top + li * laneH, width: Math.max(2, x1 - x0), height: laneH - 4, rx: 2,
        onclick: (e) => { e.stopPropagation(); select(b.frame); } }, s('title', null, `${b.frame} ${b.label} (${b.status})`)));
    }
  });
  const glyph = { trial: ['◆', 'var(--accent)'], surprise: ['!', 'var(--warn)'], alert: ['▲', 'var(--bad)'], restate: ['↻', 'var(--good)'], escalation: ['?', 'var(--bad)'], commit: ['●', 'var(--dim)'] };
  for (const m of ts.marks) {
    const [g, c] = glyph[m.kind];
    const lane = Math.max(0, ts.lanes.findIndex((l) => l.bars.some((b) => b.frame === m.frame)));
    svg.append(s('text', { class: 'mk', x: x(m.ts), y: top + lane * laneH + laneH - 5, 'text-anchor': 'middle', style: `fill:${c}`,
      onclick: (e) => { e.stopPropagation(); if (m.frame) select(m.frame); } }, g, s('title', null, `${m.kind}: ${m.text}`)));
  }
  const maxUsd = Math.max(0.01, ...ts.cost.map((p) => p.usd));
  const cy = (u) => barsH + costH - (u / maxUsd) * costH;
  if (ts.cost.length) svg.append(s('polyline', { class: 'costline', points: ts.cost.map((p) => `${x(p.ts)},${cy(p.usd)}`).join(' ') }));
  svg.append(s('text', { x: 2, y: barsH + 9 }, `$${maxUsd.toFixed(2)}`), s('text', { x: 2, y: barsH + costH }, '$0'));
  svg.append(s('text', { x: 2, y: H - 1 }, ts.start.slice(11, 16)), s('text', { x: W - 2, y: H - 1, 'text-anchor': 'end' }, `${ts.end.slice(11, 16)} · ${fmtDur((t1 - t0) / 1000)}`));
  const at = readHash().at;
  if (at) svg.append(s('line', { class: 'cursor', x1: x(at), x2: x(at), y1: 0, y2: H }));
  $('timestrip').replaceChildren(h('h3', null, 'Time · cost at configured prices'), svg);
}

// ---- side column
function renderSide() {
  const box = (title, items, empty) => h('div', { class: 'box' }, h('h3', null, title), items.length ? items : h('div', { class: 'dim' }, empty));
  const returns = view.returns.slice().reverse();
  $('lists').replaceChildren(
    box('Came back', returns.map((r) => h('div', { class: 'item', onclick: () => select(r.frame) },
      h('b', null, r.bet), h('span', { class: 'dim' }, ` ${r.frame} · ${usd(r.usdTotal)} · ${fmtDur(r.wallSeconds)} · ${r.ground}${r.early ? ' (early)' : ''}`),
      r.surprise ? h('div', { style: 'color:var(--warn);font-size:12px' }, `surprise: ${r.surpriseShort}`) : null)), 'nothing yet'),
    box('Needs a person', view.needsPerson.map((n) => h('div', { class: 'item', onclick: () => select(n.frame) },
      h('span', { class: n.kind === 'assumption' ? 'chip guess' : 'chip alert' }, n.kind === 'assumption' ? 'guess' : 'escalation'), ` ${cut(n.text, 160)}`,
      n.check ? h('div', { class: 'dim' }, `check: ${cut(n.check, 100)}`) : null)), 'nothing'),
    box('Alerts', view.alerts.map((a) => h('div', { class: 'item', onclick: () => a.frame && select(a.frame) },
      h('span', { class: a.active ? 'chip alert' : 'chip' }, a.active ? 'active' : 'cleared'), ` ${a.rule} ${a.frame || a.scope} · ${a.value}/${a.threshold}`)), 'none'),
  );
}

// ---- local ticking
function tick() {
  if (!view) return;
  const delta = (Date.now() - fetchedAt) / 1000;
  for (const el of document.querySelectorAll('.tick')) {
    if (el.dataset.live === '1') el.textContent = fmtDur(Number(el.dataset.base) + delta);
  }
}

window.addEventListener('hashchange', () => {
  const st = readHash();
  if (view && st.run === view.run.key) {
    // same run: refetch (selection and `at` change what is shown)
    refresh();
  } else refresh();
});

(async () => {
  try {
    await loadRuns();
  } catch (e) {
    $('strip').replaceChildren(h('div', { class: 'err' }, String(e.message)));
    return;
  }
  await refresh();
  timer = setInterval(tick, 5000);
})();
