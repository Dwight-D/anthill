import { readdir, readFile, stat, utimes } from 'node:fs/promises';
import type { Clock } from '../clock.ts';
import { isoSeconds } from '../clock.ts';
import { atomicWrite } from '../fsutil.ts';
import { slugify } from '../ids.ts';

export interface NoteStore {
  write(title: string, body: string, by: string): Promise<{ path: string }>; // upsert by slug
  index(): Promise<{ title: string; path: string; updatedAt: string }[]>; // sorted by path
}

/** Notes live at `notes/<slug>.md`: `# <title>`, blank line, body. Paths are relative to the run dir; the file mtime is set from the clock and serves as updatedAt. */
export function createNoteStore(runDir: string, clock: Clock): NoteStore {
  const dir = `${runDir}/notes`;
  return {
    async write(title, body) {
      const rel = `notes/${slugify(title)}.md`;
      await atomicWrite(`${runDir}/${rel}`, `# ${title}\n\n${body}\n`);
      const when = clock.now();
      await utimes(`${runDir}/${rel}`, when, when);
      return { path: rel };
    },
    async index() {
      let names: string[] = [];
      try {
        names = await readdir(dir);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
      const out: { title: string; path: string; updatedAt: string }[] = [];
      for (const n of names.filter((x) => x.endsWith('.md')).sort()) {
        const text = await readFile(`${dir}/${n}`, 'utf8');
        const first = text.split('\n', 1)[0] ?? '';
        const st = await stat(`${dir}/${n}`);
        out.push({
          title: first.replace(/^#\s*/, ''),
          path: `notes/${n}`,
          updatedAt: isoSeconds(st.mtime),
        });
      }
      return out;
    },
  };
}
