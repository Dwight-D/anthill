import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { Sequence } from '../ids.ts';
import { estimateTokens, truncateToTokens } from '../tokens.ts';

export type OutputGuard = (toolName: string, text: string) => string;

export interface OutputGuardOptions {
  runDir: string;
  frameId: string;
  /** Spill when estimateTokens(text) exceeds this (budget.maxToolResultTokens). */
  maxToolResultTokens: number;
  /** Tokens of the preview kept in the conversation (budget.spillPreviewTokens). */
  spillPreviewTokens: number;
  /** Called after a spill (the caller logs the `spill` event). */
  onSpill?: (info: { tool: string; chars: number; path: string }) => void;
}

const sequences = new Map<string, Sequence>();

/** One spill counter per run directory, seeded from the files already in `spill/`. */
function spillSequence(runDir: string): Sequence {
  let seq = sequences.get(runDir);
  if (!seq) {
    let max = 0;
    try {
      for (const n of readdirSync(`${runDir}/spill`)) {
        const m = /-(\d+)\.txt$/.exec(n);
        if (m) max = Math.max(max, Number(m[1]));
      }
    } catch {
      // no spill directory yet
    }
    seq = new Sequence('spill', max);
    sequences.set(runDir, seq);
  }
  return seq;
}

/**
 * Build the output guard for one frame. Text within the limit is returned unchanged; larger text
 * is written in full to `<runDir>/spill/<frame>-<n>.txt` and replaced by a preview plus a pointer.
 */
export function outputGuard(opts: OutputGuardOptions): OutputGuard {
  return (toolName, text) => {
    if (estimateTokens(text) <= opts.maxToolResultTokens) return text;
    const n = spillSequence(opts.runDir).nextNumber();
    const path = `${opts.runDir}/spill/${opts.frameId}-${n}.txt`;
    mkdirSync(`${opts.runDir}/spill`, { recursive: true });
    writeFileSync(path, text, 'utf8');
    opts.onSpill?.({ tool: toolName, chars: text.length, path });
    const preview = truncateToTokens(text, opts.spillPreviewTokens);
    return `${preview}\n[output truncated: ${text.length} chars; full text at ${path}]`;
  };
}
