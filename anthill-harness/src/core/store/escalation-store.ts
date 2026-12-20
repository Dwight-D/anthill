import { mkdir, readdir } from 'node:fs/promises';
import type { Clock } from '../clock.ts';
import { isoSeconds } from '../clock.ts';
import { nextSequence, readFrontmatter, serialized, writeFrontmatter } from '../fsutil.ts';

export interface Escalation {
  id: string;
  frame: string;
  status: 'open' | 'answered';
  question: string;
  context: string;
  options: string[];
  answer?: string;
}

export interface EscalationStore {
  create(e: { frame: string; question: string; context: string; options: string[] }): Promise<string>;
  get(id: string): Promise<Escalation>;
  answer(id: string, text: string): Promise<void>;
  open(): Promise<string[]>;
}

function sections(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of body.split(/^## /m).slice(1)) {
    const nl = p.indexOf('\n');
    out[(nl < 0 ? p : p.slice(0, nl)).trim()] = (nl < 0 ? '' : p.slice(nl + 1)).replace(/\s+$/, '');
  }
  return out;
}

export function createEscalationStore(runDir: string, clock: Clock): EscalationStore {
  const dir = `${runDir}/escalations`;
  const fileOf = (id: string) => `${dir}/${id}.md`;

  function render(e: Escalation, createdAt: string, answeredAt?: string) {
    const data = {
      id: e.id,
      frame: e.frame,
      status: e.status,
      'created-at': createdAt,
      'answered-at': answeredAt,
    };
    const body =
      `## Question\n${e.question}\n\n## Context\n${e.context}\n\n` +
      `## Options\n${e.options.map((o) => `- ${o}`).join('\n')}\n\n## Answer\n${e.answer ?? ''}\n`;
    return { data, body };
  }

  async function read(id: string) {
    let parsed;
    try {
      parsed = await readFrontmatter(fileOf(id));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(`escalation not found: ${id}`);
      throw e;
    }
    const s = sections(parsed.body);
    const esc: Escalation = {
      id: String(parsed.data.id),
      frame: String(parsed.data.frame),
      status: parsed.data.status === 'answered' ? 'answered' : 'open',
      question: s.Question ?? '',
      context: s.Context ?? '',
      options: (s.Options ?? '')
        .split('\n')
        .filter((l) => l.startsWith('- '))
        .map((l) => l.slice(2)),
      answer: s.Answer ? s.Answer : undefined,
    };
    return { esc, createdAt: String(parsed.data['created-at']) };
  }

  return {
    async create(e) {
      await mkdir(dir, { recursive: true });
      const { id } = await nextSequence(runDir, 'E');
      const { data, body } = render({ id, status: 'open', ...e }, isoSeconds(clock.now()));
      await writeFrontmatter(fileOf(id), data, body);
      return id;
    },
    async get(id) {
      return (await read(id)).esc;
    },
    answer(id, text) {
      return serialized(fileOf(id), async () => {
        const { esc, createdAt } = await read(id);
        esc.status = 'answered';
        esc.answer = text;
        const { data, body } = render(esc, createdAt, isoSeconds(clock.now()));
        await writeFrontmatter(fileOf(id), data, body);
      });
    },
    async open() {
      let names: string[] = [];
      try {
        names = await readdir(dir);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
      const out: string[] = [];
      for (const n of names.filter((x) => /^E-\d+\.md$/.test(x)).sort()) {
        const id = n.slice(0, -3);
        if ((await read(id)).esc.status === 'open') out.push(id);
      }
      return out;
    },
  };
}
