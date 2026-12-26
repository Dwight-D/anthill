import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';

const tier = z.enum(['small', 'medium', 'large']);
type Tier = z.infer<typeof tier>;
const posInt = z.number().int().positive();
const usdPerMTok = z.number().nonnegative();
const priceSchema = z
  .object({ input: usdPerMTok, output: usdPerMTok, cacheRead: usdPerMTok, cacheWrite: usdPerMTok })
  .strict();

export const HarnessConfigSchema = z
  .object({
    provider: z.enum(['claude', 'fake', 'openai']),
    runsDir: z.string().min(1),
    logDir: z.string().min(1).nullable(),
    prices: z.record(z.string(), priceSchema),
    models: z.object({ frame: tier, child: tier, background: tier }).strict(),
    tiers: z
      .object({
        claude: z.object({ small: z.string(), medium: z.string(), large: z.string() }).strict(),
        /** OpenAI model names per tier; filled by applyProviderDefaults when provider is openai. */
        openai: z.object({ small: z.string(), medium: z.string(), large: z.string() }).strict().optional(),
      })
      .strict(),
    budget: z
      .object({
        cap: posInt,
        softRatio: z.number().gt(0).lt(1),
        hardRatio: z.number().gt(0).lte(1),
        delegateCap: posInt,
        maxToolResultTokens: posInt,
        spillPreviewTokens: posInt,
      })
      .strict(),
    distill: z
      .object({
        summaryMaxTokens: posInt,
        backgroundMaxTokens: posInt,
        planMaxTokens: posInt,
        briefMaxTokens: posInt,
      })
      .strict(),
    limits: z
      .object({
        maxDepth: posInt,
        maxFrames: posInt,
        maxTurnsPerCycle: posInt,
        maxTurnsPerDelegate: posInt,
        maxNudges: z.number().int().nonnegative(),
        maxConsecutiveOverflows: z.number().int().nonnegative(),
      })
      .strict(),
    watchdog: z
      .object({
        contextFraction: z.number().gt(0).lte(1).nullable(),
        windowSeconds: posInt,
        windowTokens: posInt.nullable(),
        stallSeconds: posInt.nullable(),
        frameRetries: posInt.nullable(),
        budgetUsd: z.number().positive().nullable(),
        budgetTokens: posInt.nullable(),
        hardStop: z.boolean(),
        tickSeconds: posInt,
      })
      .strict(),
    notify: z
      .object({
        outbox: z.string().min(1).nullable(),
        command: z.array(z.string().min(1)).min(1).nullable(),
        timeoutSeconds: z.number().positive(),
      })
      .strict(),
    /** When to descend (DECISIONS D4): `lazy` works the goal in the first frame and pushes a step only
     *  past `pushAtFraction` of the cap, for separable work or for a cheaper tier; `eager` plans and
     *  pushes one step per task. */
    descent: z
      .object({
        mode: z.enum(['lazy', 'eager']),
        pushAtFraction: z.number().gt(0).lt(1),
        /** Lazy mode: steer a frame once per cycle when its context crosses `pushAtFraction` of the cap. */
        steer: z.boolean(),
      })
      .strict(),
    /** Delegation steer (DECISIONS D11): a large-tier frame that writes more than `implementChars`
     *  of code, or ingests more than `ingestChars` of tool results, in one cycle is steered once per
     *  kind to hand the work to a cheaper tier. null turns a threshold off. */
    delegation: z
      .object({
        implementChars: posInt.nullable(),
        ingestChars: posInt.nullable(),
        steer: z.boolean(),
      })
      .strict(),
    /** Lead frames (LEAD_SPEC §2, §8): in plan mode frames on a tier in `tiers` start as leads (no
     *  built-in tools); all others, and fresh children, are workers. `mode` picks how a lead moves the
     *  goal (DESCENT_SPEC): questions = bets and expectations (state, descend, answer; every frame has
     *  the built-ins, the tier picks the model only; a changing descent child that names no tier runs on `models.child`), plan = the LEAD_SPEC §1-7 architect
     *  (map/inquire/decide/tasks). `map` offers the map tools (plan mode default off);
     *  `maxFacts` caps the picture statements of a frame's state, `maxAnswerFacts` the statements of
     *  an answer's `happened`. `openQuestions` and `row` are retired (ANT-114), kept so old snapshots load. `rootTools` (questions mode): false gives the
     *  root the frame tools only, no built-ins (DECISIONS: tools at the root are on trial). */
    lead: z
      .object({
        tiers: z.array(tier),
        inquiryTiers: z.object({ glance: tier, survey: tier, study: tier }).strict(),
        reportMaxTokens: posInt,
        mapViewMaxTokens: posInt,
        mode: z.enum(['questions', 'plan']),
        map: z.boolean(),
        openQuestions: z.boolean(),
        maxFacts: posInt,
        maxAnswerFacts: posInt,
        rootTools: z.boolean(),
        row: z.boolean(),
      })
      .strict(),
    /** Where the charter comes from (DECISIONS D8): auto pins a plan's acceptance items without a
     *  background frame; survey always runs the background frame. */
    charter: z.object({ mode: z.enum(['auto', 'survey']) }).strict(),
    /** Step frames open with a no-tools head turn (DECISIONS D5). Default false: the step's anchor is
     *  its first assistant message. The root always has a head turn. */
    stepHeadTurn: z.boolean(),
    /** Step evidence and auto-accept (HARNESS_SPEC §5.10). */
    judge: z
      .object({
        autoAccept: z.boolean(),
        checkTimeoutSeconds: z.number().positive(),
        outputTailChars: posInt,
        diffStatMaxLines: posInt,
        maxChecks: posInt,
        shell: z.array(z.string().min(1)).min(1).nullable(),
        guardPatterns: z.array(z.string().min(1)),
      })
      .strict(),
    /** Usage or rate limits (core/engine/throttle.ts): wait and retry; past maxWaitSeconds the run is
     *  interrupted (resumable). null waits indefinitely. */
    throttle: z
      .object({
        retrySeconds: z.number().nonnegative(),
        maxWaitSeconds: posInt.nullable(),
      })
      .strict(),
    claude: z.object({ cliPath: z.string().nullable() }).strict(),
    /** OpenAI adapter options (Codex app-server, HARNESS_SPEC §9a); filled by applyProviderDefaults
     *  when provider is openai. */
    openai: z
      .object({
        codexPath: z.string().nullable(),
        networkAccess: z.boolean(),
        reasoningEffort: z.string().min(1).nullable(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (c.budget.softRatio >= c.budget.hardRatio) {
      ctx.addIssue({ code: 'custom', path: ['budget', 'softRatio'], message: 'softRatio must be below hardRatio' });
    }
    const hard = Math.floor(c.budget.cap * c.budget.hardRatio);
    const need = c.budget.maxToolResultTokens + 8000;
    if (c.budget.cap - hard < need) {
      ctx.addIssue({
        code: 'custom',
        path: ['budget', 'cap'],
        message: `headroom: cap - hard (${c.budget.cap - hard}) must be >= maxToolResultTokens + 8000 (${need})`,
      });
    }
  });

export type HarnessConfig = z.infer<typeof HarnessConfigSchema>;
/** USD per million tokens. */
export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };
export type PriceTable = Record<string, Price>;

export const DEFAULT_CONFIG: HarnessConfig = {
  provider: 'claude',
  runsDir: '.harness/runs',
  logDir: null,
  prices: {
    haiku: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
    sonnet: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
    opus: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  },
  models: { frame: 'large', child: 'medium', background: 'large' },
  tiers: { claude: { small: 'haiku', medium: 'sonnet', large: 'opus' } },
  budget: {
    cap: 300000,
    softRatio: 0.75,
    hardRatio: 0.9,
    delegateCap: 100000,
    maxToolResultTokens: 20000,
    spillPreviewTokens: 2000,
  },
  distill: { summaryMaxTokens: 1500, backgroundMaxTokens: 6000, planMaxTokens: 3000, briefMaxTokens: 3000 },
  limits: {
    maxDepth: 4,
    maxFrames: 400,
    maxTurnsPerCycle: 150,
    maxTurnsPerDelegate: 80,
    maxNudges: 2,
    maxConsecutiveOverflows: 2,
  },
  watchdog: {
    contextFraction: 0.8,
    windowSeconds: 300,
    windowTokens: 400000,
    stallSeconds: 600,
    frameRetries: 3,
    budgetUsd: null,
    budgetTokens: null,
    hardStop: false,
    tickSeconds: 15,
  },
  notify: { outbox: null, command: null, timeoutSeconds: 10 },
  judge: {
    autoAccept: false,
    checkTimeoutSeconds: 300,
    outputTailChars: 1500,
    diffStatMaxLines: 30,
    maxChecks: 8,
    shell: null,
    guardPatterns: [
      '**/test/**',
      '**/tests/**',
      '**/__tests__/**',
      '**/*.test.*',
      '**/*.spec.*',
      '**/*_test.*',
      '**/test_*.py',
      '**/package.json',
      '**/Makefile',
    ],
  },
  descent: { mode: 'lazy', pushAtFraction: 0.45, steer: true },
  delegation: { implementChars: 12000, ingestChars: 80000, steer: false },
  lead: {
    tiers: ['large'],
    inquiryTiers: { glance: 'small', survey: 'small', study: 'medium' },
    reportMaxTokens: 1500,
    mapViewMaxTokens: 4000,
    mode: 'questions',
    map: false,
    openQuestions: true,
    maxFacts: 7,
    maxAnswerFacts: 5,
    rootTools: true,
    row: true,
  },
  charter: { mode: 'auto' },
  stepHeadTurn: false,
  throttle: { retrySeconds: 300, maxWaitSeconds: null },
  claude: { cliPath: null },
};

/** Tier → model names of the OpenAI provider (Codex app-server). */
export const OPENAI_DEFAULT_TIERS: Record<Tier, string> = {
  small: 'gpt-6.1-terra',
  medium: 'gpt-6.2-sol',
  large: 'gpt-6.3-astra',
};

/** API-equivalent prices (USD per 1M tokens) of the OpenAI tier models; cacheWrite is the 30-minute write rate. */
export const OPENAI_DEFAULT_PRICES: PriceTable = {
  'gpt-6.3-astra': { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 },
  'gpt-6.2-sol': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'gpt-6.1-terra': { input: 1, output: 5, cacheRead: 0.05, cacheWrite: 1.25 },
};

/** Default OpenAI adapter options. */
export const OPENAI_DEFAULT_OPTIONS: NonNullable<HarnessConfig['openai']> = {
  codexPath: null,
  networkAccess: false,
  reasoningEffort: null,
};

export class ConfigError extends Error {}

type Json = Record<string, unknown>;

function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Recursive merge: objects merge key by key, everything else is replaced by the later source. */
export function mergeConfig(base: Json, over: Json): Json {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] = isObject(v) && isObject(out[k]) ? mergeConfig(out[k] as Json, v) : v;
  }
  return out;
}

function readJsonFile(path: string): Json {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (e) {
    throw new ConfigError(`cannot read config file ${path}: ${(e as Error).message}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new ConfigError(`invalid JSON in ${path}: ${(e as Error).message}`);
  }
  if (!isObject(parsed)) throw new ConfigError(`config file ${path} must contain a JSON object`);
  return parsed;
}

export interface LoadConfigOptions {
  workdir: string;
  /** Path given with --config. */
  configFile?: string;
  /** Partial config built from CLI flags (highest precedence). */
  flags?: Json;
}

/** Layering, later wins: defaults < <workdir>/harness.config.json < configFile < flags. */
export function loadConfig(opts: LoadConfigOptions): HarnessConfig {
  let merged: Json = structuredClone(DEFAULT_CONFIG) as unknown as Json;
  const workdirFile = join(resolve(opts.workdir), 'harness.config.json');
  if (existsSync(workdirFile)) merged = mergeConfig(merged, readJsonFile(workdirFile));
  if (opts.configFile) merged = mergeConfig(merged, readJsonFile(resolve(opts.configFile)));
  if (opts.flags) merged = mergeConfig(merged, opts.flags);
  return parseConfig(applyProviderDefaults(merged));
}

/**
 * Fills the defaults of the selected provider that DEFAULT_CONFIG does not carry: for `openai`,
 * `tiers.openai`, the `openai` options (key by key) and every missing OpenAI price row. Any other
 * provider is returned untouched. User values always win.
 */
export function applyProviderDefaults(c: Json): Json {
  if (c.provider !== 'openai') return c;
  const tiers = isObject(c.tiers) ? c.tiers : {};
  const prices = isObject(c.prices) ? c.prices : {};
  const filledPrices: Json = { ...prices };
  for (const [model, price] of Object.entries(OPENAI_DEFAULT_PRICES)) {
    if (filledPrices[model] === undefined) filledPrices[model] = { ...price };
  }
  return {
    ...c,
    tiers: { ...tiers, openai: tiers.openai === undefined ? { ...OPENAI_DEFAULT_TIERS } : tiers.openai },
    openai: isObject(c.openai) ? mergeConfig({ ...OPENAI_DEFAULT_OPTIONS }, c.openai) : c.openai === undefined ? { ...OPENAI_DEFAULT_OPTIONS } : c.openai,
    prices: filledPrices,
  };
}

/** Tier → model name of the config's provider. */
export function tierModels(c: HarnessConfig): Record<Tier, string> {
  if (c.provider === 'openai') return c.tiers.openai ?? OPENAI_DEFAULT_TIERS;
  return c.tiers.claude;
}

/** Validate a full config object; throws ConfigError listing every issue. */
export function parseConfig(value: unknown): HarnessConfig {
  const r = HarnessConfigSchema.safeParse(value);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
    throw new ConfigError(`invalid config: ${msg}`);
  }
  return r.data;
}

/** The directory holding run directories: `logDir` when set, else `runsDir`, resolved against the workdir. */
export function runsDirFor(config: HarnessConfig, workdir: string): string {
  return resolve(workdir, config.logDir ?? config.runsDir);
}

/**
 * The `watchdog` section of a config file, validated and filled with the watchdog defaults, or
 * undefined when the file has none. Used by `resume --config` to replace the snapshot's section.
 */
export function readWatchdogSection(configFile: string): HarnessConfig['watchdog'] | undefined {
  const file = readJsonFile(resolve(configFile));
  if (!isObject(file.watchdog)) return undefined;
  return parseConfig(mergeConfig(structuredClone(DEFAULT_CONFIG) as unknown as Json, { watchdog: file.watchdog })).watchdog;
}

/** Parse a stored config snapshot, filling keys added after the snapshot was written. */
export function withDefaults(snapshot: unknown): HarnessConfig {
  const base = structuredClone(DEFAULT_CONFIG) as unknown as Json;
  if (!isObject(snapshot)) return parseConfig(snapshot);
  let snap: Json = snapshot;
  // A run started before lead.mode existed resumes as the plan-mode architect with its map.
  if (!isObject(snap.lead) || snap.lead.mode === undefined) {
    snap = { ...snap, lead: { ...(isObject(snap.lead) ? snap.lead : {}), mode: 'plan', map: true } };
  }
  return parseConfig(applyProviderDefaults(mergeConfig(base, snap)));
}
