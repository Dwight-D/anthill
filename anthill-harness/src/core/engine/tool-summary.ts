import type { Builtin } from '../provider.ts';

/** Trim, collapse whitespace runs to one space, end with "…" when cut to `n` characters. */
export function cut(s: string, n: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : `${t.slice(0, Math.max(0, n - 1)).trimEnd()}…`;
}

const SUMMARY_MAX = 200;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const first = (o: Record<string, unknown>, ...keys: string[]): string => {
  for (const k of keys) {
    const v = str(o[k]);
    if (v) return v;
  }
  return '';
};

/**
 * One line saying what a tool call asked, cut to 200 characters. Never includes written content
 * (`content`, `old_string`, `new_string`). An input that is not an object gives "".
 */
export function toolSummary(builtin: Builtin | undefined, name: string, input: unknown): string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return '';
  const o = input as Record<string, unknown>;
  let s = '';
  switch (builtin) {
    case 'shell':
      s = first(o, 'command', 'cmd');
      break;
    case 'read':
    case 'write':
    case 'edit':
      s = first(o, 'file_path', 'path', 'file');
      break;
    case 'grep': {
      const p = first(o, 'pattern', 'query');
      const where = first(o, 'path');
      const glob = first(o, 'glob');
      s = `${p}${where ? ` in ${where}` : ''}${glob ? ` (${glob})` : ''}`;
      break;
    }
    case 'glob': {
      const where = first(o, 'path');
      s = `${first(o, 'pattern', 'glob')}${where ? ` in ${where}` : ''}`;
      break;
    }
    default: {
      const base = name.replace(/^mcp__[^_]*__/, '').replace(/^.*__/, '');
      if (base === 'state') s = str(o.want);
      else if (base === 'descend')
        s = Array.isArray(o.rivals) && !str(o.bet)
          ? o.rivals.map((r) => str((r as Record<string, unknown> | undefined)?.bet)).filter(Boolean).join(', ')
          : str(o.bet);
      else if (base === 'trial' && Array.isArray(o.rivals))
        s = o.rivals.map((r) => str((r as Record<string, unknown> | undefined)?.bet)).filter(Boolean).join(', ');
      else if (base === 'answer') {
        const h = Array.isArray(o.happened) ? str(o.happened[0]) : str(o.happened);
        s = `${str(o.ground)}${h ? `: ${h}` : ''}`;
      } else s = JSON.stringify(o);
    }
  }
  return cut(s, SUMMARY_MAX);
}
