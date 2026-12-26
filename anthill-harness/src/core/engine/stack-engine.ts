import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { runsDirFor, type HarnessConfig } from '../../config.ts';
import { systemClock, isoSeconds, type Clock } from '../clock.ts';
import { RunLock } from '../fsutil.ts';
import { createGit, type Git } from '../git.ts';
import { runId } from '../ids.ts';
import {
  ALL_BUILTINS,
  READ_ONLY_BUILTINS,
  ContinuationRejected,
  ProviderIntegrityError,
  type AgentProvider,
  type FrameRequest,
  type Msg,
  type ToolDef,
} from '../provider.ts';
import { createEscalationStore } from '../store/escalation-store.ts';
import { createEventLog, type EventLog, type HarnessEvent } from '../store/event-log.ts';
import {
  createFrameStore,
  descentBet,
  descentFrom,
  descentReadOnly,
  type Answer,
  type Descent,
  type FrameIntent,
  type FrameRecord,
  type FrameStore,
  type Outcome,
  type PendingInput,
  type Trial,
  type TrialRival,
} from '../store/frame-store.ts';
import { createNoteStore } from '../store/note-store.ts';
import { createRunStore, type RunRecord, type RunStore } from '../store/run-store.ts';
import { createTaskStore, type Task, type TaskStore } from '../store/task-store.ts';
import { firstLine, resolveRef, type FreshRunner, type ToolDeps } from '../tools/deps.ts';
import { applyVerdict } from '../tools/frame-tools.ts';
import { isSurprise } from '../tools/question-tools.ts';
import { createMapStore } from '../store/map-store.ts';
import { frameToolset, leadToolset, questionToolset } from '../tools/toolsets.ts';
import { createLineLog } from '../store/line-log.ts';
import { collectEvidence, decideAutoAccept, renderEvidence, type Evidence } from './evidence.ts';
import { budgetLimits } from './budget.ts';
import { createFrameRunner, type FrameRunner, type RunResult } from './frame-runner.ts';
import { parsePlan, planBackground, planCharter } from './plan-charter.ts';
import { frameSystem, headTurnSuffix, headTurnSuffixLead, HEAD_TURN_SUFFIX_QUESTIONS, leadSystem, questionsSystem } from './prompts.ts';
import { createNotifier, resumeCommand, watchNotice, type NoticeBody, type Notifier } from './notify.ts';
import { createWatchdog, formatWatchValue, type WatchAlert, type Watchdog } from './watchdog.ts';
import { isThrottled, waitOutThrottle } from './throttle.ts';
import {
  renderAutoSummary,
  renderBackgroundHead,
  renderCharter,
  renderAnswer,
  renderCycle,
  renderDescentHead,
  forksParent,
  renderPrefix,
  renderQuestionsCycle,
  renderRootHead,
  renderStepHead,
  type RenderDeps,
} from './render.ts';

export interface StackEngine {
  start(input: { kind: 'text' | 'file'; source: string }): Promise<RunRecord>;
  resume(opts: { answer?: string }): Promise<RunRecord>;
  /** Interrupt the active run: the active frame becomes `pending` (resumed) and the run `interrupted`. */
  interrupt(): Promise<void>;
  /** The run directory: set by `start`, or given in the deps for `resume`. */
  readonly runDir: string | undefined;
}

export interface StackEngineDeps {
  config: HarnessConfig;
  workdir: string;
  provider: AgentProvider;
  clock?: Clock;
  /** Default: `createGit(workdir)`. */
  git?: Git;
  /** Directory holding run directories. Default: `resolve(workdir, config.runsDir)`. */
  runsDir?: string;
  /** The run directory `resume` continues. `start` creates its own under `runsDir`. */
  runDir?: string;
  /** Wait before the single retry of an errored cycle (§5.4 B). Default 10 000 ms. */
  retryDelayMs?: number;
  /** Builds the runner of fresh handoff children (§5.7). */
  freshRunner?: (deps: ToolDeps) => FreshRunner;
  /** Renders `report.md` at run end (§7.8). */
  renderReport?: (runDir: string) => Promise<string>;
  /** Called after `run_end` is logged: writes `metrics.json` and the `runs.jsonl` summary line. */
  recordMetrics?: (runDir: string) => Promise<void>;
  /** Called for every event appended to the log (progress output). */
  onEvent?: (e: HarnessEvent) => void;
}

/** A condition that ends the run as failed (e.g. the frame limit). */
class RunFailure extends Error {}

interface Session {
  runDir: string;
  run: RunStore;
  frames: FrameStore;
  tasks: TaskStore;
  events: EventLog;
  render: RenderDeps;
  tools: ToolDef[];
  /** The toolset of lead frames (LEAD_SPEC §2). */
  leadTools: ToolDef[];
  /** The toolset of frames on a line of questions (DESCENT_SPEC). */
  questionTools: ToolDef[];
  /** The same without `descend`: the toolset of a frame on the last level. */
  questionToolsLast: ToolDef[];
  runner: FrameRunner;
  lock: RunLock;
  watchdog: Watchdog;
  notifier: Notifier;
}

/** Separates a step's head from its first cycle message when both ride in one request. */
const HEAD_JOIN = '\n\n';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createStackEngine(deps: StackEngineDeps): StackEngine {
  const clock = deps.clock ?? systemClock;
  const config = deps.config;
  const workdir = deps.workdir;
  const git = deps.git ?? createGit(workdir);
  const limits = budgetLimits(config.budget);
  const retryDelay = deps.retryDelayMs ?? 10_000;
  let currentRunDir = deps.runDir;
  let interruptRequested = false;
  let activeRunner: FrameRunner | undefined;
  let watchdogStop: WatchAlert | undefined;

  const stamp = () => isoSeconds(clock.now());

  /** Frames on a line of questions (DESCENT_SPEC): the root, and every child a descent opened. The tier picks the model only. */
  const questionsMode = config.lead.mode === 'questions';
  const usesQuestions = (f: FrameRecord): boolean => questionsMode && (f.kind === 'root' || f.descent !== undefined);
  /** A questions run of any root tier: no background frame, no charter. */
  const questionsRun = questionsMode;
  /** A frame opened read-only reads and reports; the root never is. */
  const readOnlyOf = (f: FrameRecord): boolean => descentReadOnly(f.descent);

  /**
   * A throttled request (usage or rate limit) waits one retry interval and is retried; it never
   * counts as a frame error. Returns false when the throttle outlasted `throttle.maxWaitSeconds`:
   * the run is then interrupted (resumable).
   */
  async function throttleWait(s: Session, frame: string, error: string | undefined, since: number): Promise<boolean> {
    const policy = config.throttle;
    await s.events.append({
      type: 'throttled',
      frame,
      error: (error ?? '').slice(0, 300),
      retrySeconds: policy.retrySeconds,
      waitedSeconds: Math.round((Date.now() - since) / 1000),
    });
    const keep = await waitOutThrottle(policy, since, Date.now, () => interruptRequested);
    if (!keep) {
      await s.events.append({ type: 'throttle_gave_up', frame, waitedSeconds: Math.round((Date.now() - since) / 1000) });
      interruptRequested = true;
    }
    return keep && !interruptRequested;
  }

  function open(runDir: string, lock: RunLock): Session {
    const run = createRunStore(runDir, clock);
    const frames = createFrameStore(runDir, clock);
    const tasks = createTaskStore(runDir, clock);
    const notes = createNoteStore(runDir, clock);
    const escalations = createEscalationStore(runDir, clock);
    const base = createEventLog(runDir, clock);
    const emitBase = async (e: Omit<HarnessEvent, 'ts'>): Promise<void> => {
      await base.append(e);
      deps.onEvent?.({ ts: stamp(), ...e } as HarnessEvent);
    };
    const notifier = createNotifier({ config: config.notify, workdir, runDir, clock, emit: emitBase });
    const watchdog = createWatchdog({
      config,
      runDir,
      runId: basename(runDir),
      clock,
      emit: async (e) => {
        await base.append(e);
        deps.onEvent?.({ ts: stamp(), ...e } as HarnessEvent);
      },
      onBudgetBreach: stopForWatchdog,
      notify: (kind, a) => notifier.send(watchNotice(kind, a)),
    });
    const events: EventLog = {
      async append(e) {
        const ev = { ts: stamp(), ...e } as HarnessEvent;
        await base.append(e);
        deps.onEvent?.(ev);
        await watchdog.observe(ev);
      },
      read: (f) => base.read(f),
    };
    const toolDeps: ToolDeps = { config, run, frames, tasks, notes, escalations, events, runDir };
    toolDeps.stamp = stamp;
    if (deps.freshRunner) toolDeps.runFresh = deps.freshRunner(toolDeps);
    toolDeps.steps = {
      baseline: () => snapshot(session),
      evidence: (c, p) => gatherEvidence(session, c, p),
      changedSince: (fr) => changedSince(session, fr),
    };
    const tools = frameToolset(toolDeps);
    const leadTools = leadToolset(toolDeps);
    const questionTools = questionToolset(toolDeps);
    const questionToolsLast = questionToolset(toolDeps, { descend: false });
    const runner = createFrameRunner({ provider: deps.provider, events, runDir, budget: config.budget, descent: config.descent, delegation: config.delegation });
    activeRunner = runner;
    const session: Session = {
      runDir,
      run,
      frames,
      tasks,
      events,
      render: { runDir, run, frames, tasks, notes, escalations },
      tools,
      leadTools,
      questionTools,
      questionToolsLast,
      runner,
      lock,
      watchdog,
      notifier,
    };
    // A frame that sets a task done gets that task committed at once, so each task's changes
    // land in their own commit even when one cycle finishes several tasks (§5.9).
    toolDeps.onTaskDone = () => commitStep(session);
    return session;
  }

  /** Hard stop on a budget breach: interrupt like a user interruption; never awaits the runner. */
  function stopForWatchdog(a: WatchAlert): void {
    if (watchdogStop) return;
    watchdogStop = a;
    interruptRequested = true;
    void activeRunner?.interrupt().catch(() => undefined);
  }

  async function recordWatchdogStop(s: Session, a: WatchAlert): Promise<void> {
    await s.events.append({
      type: 'watchdog_stop',
      ...(a.frame ? { frame: a.frame } : {}),
      rule: a.rule,
      value: a.value,
      threshold: a.threshold,
    });
    await writeReport(s);
  }

  // ---- frame creation -------------------------------------------------------------------------

  const blankFrame = (
    kind: FrameRecord['kind'],
    depth: number,
    tier: FrameRecord['tier'],
  ): Omit<FrameRecord, 'id' | 'createdAt'> => ({
    kind,
    depth,
    tier,
    ...(questionsMode ? {} : { role: config.lead.tiers.includes(tier) ? ('lead' as const) : ('worker' as const) }),
    status: 'pending',
    cycles: 0,
    nudges: 0,
    consecutiveOverflows: 0,
    maxContextTokens: 0,
    requests: 0,
  });

  async function frameStart(s: Session, f: FrameRecord): Promise<void> {
    await s.events.append({
      type: 'frame_start',
      frame: f.id,
      kind: f.kind,
      parent: f.parent,
      depth: f.depth,
      tier: f.tier,
      ...(f.role ? { role: f.role } : {}),
      cap: config.budget.cap,
      task: f.task,
      ...(f.descent ? { from: descentFrom(f.descent), readOnly: descentReadOnly(f.descent) } : {}),
    });
  }

  async function startBackground(s: Session, run: RunRecord): Promise<void> {
    const goal = (await s.run.readText('goal.md')) ?? '';
    const inputPath = run.input.kind === 'file' ? `${s.runDir}/input.md` : undefined;
    const f = await s.frames.create(
      blankFrame('background', 0, config.models.background),
      renderBackgroundHead({
        goal,
        workdir,
        runDir: s.runDir,
        ...(inputPath ? { inputPath } : {}),
        backgroundMaxTokens: config.distill.backgroundMaxTokens,
      }),
    );
    await s.run.update({ backgroundFrame: f.id, stack: [f.id] });
    await frameStart(s, f);
  }

  /** Charter from a plan file's acceptance items, no model call (HARNESS_SPEC §5.2a). */
  async function charterFromPlan(s: Session, run: RunRecord): Promise<boolean> {
    if (run.config.charter.mode !== 'auto' || run.input.kind !== 'file') return false;
    const inputPath = `${s.runDir}/input.md`;
    const text = await s.run.readText('input.md');
    if (text === undefined || text === null) return false;
    const charter = planCharter(parsePlan(text), inputPath);
    if (!charter) return false;
    const rendered = renderCharter(charter);
    await s.run.writeText('background.md', planBackground(inputPath));
    await s.run.writeText('charter.md', rendered);
    await s.events.append({ type: 'charter', source: 'plan', criteria: charter.criteria.length, chars: rendered.length });
    await s.run.update({ phase: 'main', charterSource: 'plan' });
    return true;
  }

  async function startRoot(s: Session, run: RunRecord): Promise<void> {
    const goal = (await s.run.readText('goal.md')) ?? '';
    const charter = (await s.run.readText('charter.md')) ?? '';
    const background = (await s.run.readText('background.md')) ?? '';
    const lead = config.lead.tiers.includes(config.models.frame);
    const goalText = (lead || questionsRun) && run.input?.kind === 'file' ? ((await s.run.readText('input.md')) ?? '') : '';
    const f = await s.frames.create(
      { ...blankFrame('root', 0, config.models.frame), ...(run.rootNext ? { next: run.rootNext } : {}) },
      (id) =>
        renderRootHead({
          goal,
          charter,
          background,
          runDir: s.runDir,
          workdir,
          frameId: id,
          cap: config.budget.cap,
          lead,
          ...(questionsRun ? { questions: true } : {}),
          ...(goalText ? { goalText } : {}),
          ...(run.charterSource === 'plan' ? { survey: `${s.runDir}/input.md` } : {}),
        }),
    );
    await s.run.update({ rootFrame: f.id, stack: [f.id] });
    await frameStart(s, f);
  }

  // ---- requests -------------------------------------------------------------------------------

  function request(
    s: Session,
    f: FrameRecord,
    p: Pick<FrameRequest, 'prefix' | 'append' | 'maxTurns'> & {
      continuation?: FrameRequest['continuation'];
      anchorAt?: FrameRequest['anchorAt'];
    },
  ): Omit<FrameRequest, 'outputGuard'> {
    return {
      frameId: f.id,
      system: usesQuestions(f)
        ? questionsSystem({ map: config.lead.map })
        : f.role === 'lead'
          ? leadSystem(config.lead.map)
          : frameSystem(config.descent),
      ...(p.anchorAt ? { anchorAt: p.anchorAt } : {}),
      model: f.tier,
      cwd: workdir,
      tools: usesQuestions(f) ? (f.depth >= config.limits.maxDepth ? s.questionToolsLast : s.questionTools) : f.role === 'lead' ? s.leadTools : s.tools,
      builtins: usesQuestions(f)
        ? f.kind === 'root' && !config.lead.rootTools
          ? []
          : readOnlyOf(f)
            ? [...READ_ONLY_BUILTINS]
            : [...ALL_BUILTINS]
        : f.role === 'lead'
          ? []
          : [...ALL_BUILTINS],
      ...(p.continuation ? { continuation: p.continuation } : {}),
      prefix: p.prefix,
      append: p.append,
      maxTurns: p.maxTurns,
    };
  }

  async function account(s: Session, f: FrameRecord, r: RunResult): Promise<FrameRecord> {
    const cur = await s.frames.get(f.id);
    return s.frames.update(f.id, {
      requests: cur.requests + r.requests,
      maxContextTokens: Math.max(cur.maxContextTokens, r.maxContextTokens),
    });
  }

  // ---- head turn (§5.4 A) ---------------------------------------------------------------------

  /** The root, the background frame and (with `stepHeadTurn`) steps open with a head turn. A step
   *  without one is anchored at its first assistant message of its first cycle (DECISIONS D5). */
  const hasHeadTurn = (f: FrameRecord): boolean => f.kind !== 'step' || config.stepHeadTurn;

  /**
   * Run F's head turn and store the anchor. `reanchor` reruns it without continuation for a frame
   * that already has a cycle in flight (§5.6): approach and anchor are replaced, `pending` is kept.
   * Returns false when the frame was popped as failed or the run was interrupted.
   */
  async function headTurn(s: Session, f: FrameRecord, reanchor = false): Promise<boolean> {
    const head = await s.frames.head(f.id);
    const parent = f.parent ? await s.frames.get(f.parent) : undefined;
    const parentCont =
      reanchor || !forksParent(f) || !deps.provider.capabilities.nativeContinuation ? undefined : parent?.anchor?.continuation;
    await s.frames.update(f.id, { status: 'running' });
    let why = 'unknown';
    let providerError = false;
    let throttledSince: number | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const continuation = attempt === 0 ? parentCont : undefined;
      const fresh = await s.frames.get(f.id);
      const prefix: Msg[] = [{ role: 'user', text: await renderPrefix(s.frames, fresh) }];
      const suffix = usesQuestions(fresh)
        ? HEAD_TURN_SUFFIX_QUESTIONS
        : fresh.role === 'lead'
          ? headTurnSuffixLead()
          : headTurnSuffix(config.descent);
      const req = request(s, fresh, {
        ...(continuation ? { continuation } : {}),
        prefix,
        // With a continuation the parent's conversation holds the ancestors; the head is appended.
        // Without one, the prefix already ends with F's head.
        append: continuation ? head + (suffix === HEAD_TURN_SUFFIX_QUESTIONS ? HEAD_JOIN : '') + suffix : suffix.trimStart(),
        maxTurns: 1,
      });
      let result: RunResult;
      try {
        result = await s.runner.run(fresh, req, limits, { questions: usesQuestions(fresh) });
      } catch (e) {
        if (!(e instanceof ContinuationRejected)) throw e;
        await s.events.append({
          type: 'continuation_fallback',
          frame: f.id,
          anchorVersion: fresh.anchor?.version ?? 0,
          error: (e as Error).message,
        });
        why = 'continuation rejected';
        continue;
      }
      const cur = await account(s, f, result);
      if (interruptRequested && result.reason === 'interrupted') return false;
      if (result.reason === 'end_turn') {
        await s.frames.setApproach(f.id, result.lastText);
        const anchor = {
          ...(result.continuation ? { continuation: result.continuation } : {}),
          version: (cur.anchor?.version ?? 0) + 1,
          contextTokens: result.maxContextTokens,
        };
        await s.frames.update(f.id, { anchor, status: 'running', ...(reanchor ? {} : { pending: { kind: 'first' } }) });
        await s.events.append({
          type: 'head_turn',
          frame: f.id,
          anchorVersion: anchor.version,
          contextTokens: anchor.contextTokens,
        });
        return true;
      }
      if (isThrottled(result) && !interruptRequested) {
        throttledSince ??= Date.now();
        if (!(await throttleWait(s, f.id, result.error, throttledSince))) return false;
        attempt -= 1; // a throttled attempt does not count
        continue;
      }
      throttledSince = undefined;
      why = result.error ? `${result.reason}: ${result.error}` : result.reason;
      providerError = result.reason === 'error';
      if (result.reason === 'error' && retryDelay > 0) await sleep(retryDelay);
    }
    if (providerError && !interruptRequested) {
      await s.events.append({ type: 'cycle_end', frame: f.id, reason: 'error', interrupt: true, error: why.slice(0, 300) });
      interruptRequested = true;
      return false;
    }
    await pop(s, f, 'failed', `head turn failed: ${why}`);
    return false;
  }

  // ---- cycle (§5.4 B) -------------------------------------------------------------------------

  async function cycle(s: Session, f0: FrameRecord): Promise<void> {
    let f = f0;
    await s.frames.setIntent(f.id, undefined);
    const renderMsg = (fr: FrameRecord) => (usesQuestions(fr) ? renderQuestionsCycle(s.render, fr) : renderCycle(s.render, fr));
    let message = await renderMsg(f);
    await s.events.append({ type: 'cycle_start', frame: f.id, cycle: f.cycles + 1, pending: f.pending?.kind ?? 'first' });
    await s.frames.update(f.id, { status: 'running' });

    let result: RunResult;
    let errors = 0;
    let throttledSince: number | undefined;
    let reanchored = false;
    let forkRejected = false; // a step's first cycle: the parent anchor was refused
    const noHead = !hasHeadTurn(f);
    for (;;) {
      const native = deps.provider.capabilities.nativeContinuation;
      // A frame without an anchor (a step with no head turn, first cycle) forks from its parent's anchor.
      const first = !f.anchor;
      const parentCont =
        first && native && !forkRejected && f.parent && forksParent(f) ? (await s.frames.get(f.parent)).anchor?.continuation : undefined;
      const cont = first ? parentCont : native ? f.anchor?.continuation : undefined;
      const approach = (await s.frames.approach(f.id)) ?? '';
      const prefix: Msg[] = cont
        ? []
        : [
            { role: 'user', text: await renderPrefix(s.frames, f) },
            ...(noHead && approach === '' ? [] : [{ role: 'assistant' as const, text: approach }]),
          ];
      const req = request(s, f, {
        ...(cont ? { continuation: cont } : {}),
        ...(first ? { anchorAt: 'first_assistant' as const } : {}),
        prefix,
        // The step's head rides with its first cycle message when it forks from the parent's anchor.
        append: first && cont ? (await s.frames.head(f.id)) + HEAD_JOIN + message : message,
        maxTurns: config.limits.maxTurnsPerCycle,
      });
      try {
        result = await s.runner.run(f, req, limits, { questions: usesQuestions(f) });
      } catch (e) {
        if (!(e instanceof ContinuationRejected) || reanchored) throw e;
        reanchored = true;
        await s.events.append({
          type: 'continuation_fallback',
          frame: f.id,
          anchorVersion: (f.anchor?.version ?? 0) + 1,
          error: (e as Error).message,
        });
        if (noHead) {
          // No head turn to rerun: continue from the rendered prefix. The anchor loses its continuation.
          if (first) forkRejected = true;
          else f = await s.frames.update(f.id, { anchor: { version: f.anchor!.version + 1, contextTokens: f.anchor!.contextTokens } });
          continue;
        }
        if (!(await headTurn(s, f, true))) return;
        f = await s.frames.get(f.id);
        message = await renderMsg(f); // the Budget line reads the new anchor
        continue;
      }
      await account(s, f, result);
      if (isThrottled(result) && !interruptRequested) {
        throttledSince ??= Date.now();
        if (await throttleWait(s, f.id, result.error, throttledSince)) continue;
        return; // gave up or interrupted: drive() marks the run interrupted (resumable)
      }
      throttledSince = undefined;
      if (result.reason === 'error' && !interruptRequested && errors++ < 1) {
        if (retryDelay > 0) await sleep(retryDelay);
        continue;
      }
      break;
    }
    if (interruptRequested && result.reason === 'interrupted') return;
    if (result.reason === 'error' && !interruptRequested) {
      // The provider failed (auth, network, unknown) after the retry: not the frame's doing. Stop the
      // run interrupted (resumable) with the stack intact; no frame is popped as failed.
      await s.events.append({
        type: 'cycle_end',
        frame: f.id,
        reason: 'error',
        interrupt: true,
        error: (result.error ?? '').slice(0, 300),
        maxContextTokens: result.maxContextTokens,
        requests: result.requests,
      });
      interruptRequested = true;
      return;
    }

    if (!f.anchor) {
      // First cycle of a frame without a head turn: its first assistant message is the anchor.
      const anchor = {
        ...(result.continuation ? { continuation: result.continuation } : {}),
        version: 1,
        contextTokens: result.firstTextContextTokens ?? result.maxContextTokens,
      };
      f = await s.frames.update(f.id, { anchor });
      if (result.firstText !== undefined) await s.frames.setApproach(f.id, result.firstText);
      await s.events.append({
        type: 'anchor',
        frame: f.id,
        anchorVersion: anchor.version,
        contextTokens: anchor.contextTokens,
        at: 'first_assistant',
        native: result.continuation !== undefined,
      });
    }

    await commitStep(s);

    const cur = await s.frames.get(f.id);
    const intent = result.reason === 'end_frame' ? await s.frames.intent(f.id) : undefined;
    await s.events.append({
      type: 'cycle_end',
      frame: f.id,
      reason: result.reason,
      intent: intent?.kind,
      maxContextTokens: result.maxContextTokens,
      requests: result.requests,
    });
    const cycles = cur.cycles + 1;
    const head = await s.frames.head(f.id);

    if (intent) {
      await s.frames.update(f.id, { cycles, nudges: 0, consecutiveOverflows: 0 });
      switch (intent.kind) {
        case 'push':
          return pushChild(s, cur, intent);
        case 'complete':
          await completeTask(s, cur, intent);
          return pop(s, cur, intent.outcome, intent.summary, {
            files: intent.files,
            ...(intent.assessment ? { assessment: intent.assessment } : {}),
          });
        case 'fail':
          if (cur.task) await s.tasks.update(cur.task, { status: 'blocked', appendLog: intent.reason }, f.id);
          return pop(s, cur, 'failed', `failed: ${intent.reason}`);
        case 'escalate':
          await s.frames.update(f.id, { status: 'escalated' });
          await s.run.update({ status: 'escalated' });
          await s.events.append({ type: 'escalation', frame: f.id, id: intent.escalation });
          return;
        case 'descend':
          return pushChild(s, cur, intent);
        case 'trial':
          return startTrial(s, cur, intent);
        case 'answer': {
          const answer: Answer = {
            happened: intent.happened,
            ...(intent.surprise ? { surprise: intent.surprise } : {}),
            left: intent.left,
            ...(intent.above ? { above: intent.above } : {}),
            pointers: [...intent.pointers],
            ground: intent.ground,
          };
          if (usesQuestions(cur) && !readOnlyOf(cur)) {
            const sha = await commitAnswer(s, cur, answer);
            if (sha) answer.pointers.push(`commit ${sha}`);
          }
          await s.events.append({
            type: 'answer',
            frame: f.id,
            ...(cur.descent ? { from: descentFrom(cur.descent), readOnly: descentReadOnly(cur.descent) } : {}),
            happened: answer.happened.length,
            pointers: answer.pointers.length,
            surprise: answer.surprise !== undefined && isSurprise(answer.surprise),
            ground: answer.ground,
            outcome: 'done',
          });
          return pop(s, cur, 'done', renderAnswer(answer), { answer });
        }
        case 'report':
          break;
      }
    }

    const auto = renderAutoSummary(cur, head, result);
    if (result.reason === 'interrupted' && result.budget === 'hard') return overflowOrPop(s, cur, cycles, 'overflow', auto);
    if (result.reason === 'max_turns') return overflowOrPop(s, cur, cycles, 'exhausted', auto);
    if (result.reason === 'end_turn' || result.reason === 'end_frame') {
      const nudges = cur.nudges + 1;
      if (nudges <= config.limits.maxNudges) {
        await s.frames.update(f.id, { cycles, nudges, pending: { kind: 'nudge', reason: 'no_frame_tool' } });
        return;
      }
      await s.frames.update(f.id, { cycles });
      return pop(s, cur, 'failed', auto);
    }
    await s.frames.update(f.id, { cycles });
    return pop(s, cur, 'failed', auto);
  }

  async function overflowOrPop(
    s: Session,
    f: FrameRecord,
    cycles: number,
    outcome: 'overflow' | 'exhausted',
    auto: string,
  ): Promise<void> {
    if (f.kind === 'root' || f.kind === 'background') {
      const n = f.consecutiveOverflows + 1;
      if (n <= config.limits.maxConsecutiveOverflows) {
        await s.frames.setSummary(f.id, auto);
        await s.frames.update(f.id, { cycles, consecutiveOverflows: n, pending: { kind: 'overflow_retry' } });
        return;
      }
      await s.frames.update(f.id, { cycles, consecutiveOverflows: n });
    } else {
      await s.frames.update(f.id, { cycles });
    }
    return pop(s, f, outcome, auto);
  }

  /**
   * Push order (a kill leaves nothing orphaned): the parent is marked `waiting` first, then the
   * child is created and attached. A `waiting` frame at the bottom of the stack is a push in flight;
   * `resumePush` completes it from the stored intent, reusing an already created child.
   */
  type PushIntent = Extract<FrameIntent, { kind: 'push' | 'descend' }>;

  async function pushChild(s: Session, f: FrameRecord, intent: PushIntent): Promise<void> {
    if ((await s.frames.list()).length >= config.limits.maxFrames) throw new RunFailure('frame limit');
    await s.frames.update(f.id, { ...(intent.kind === 'push' ? { next: intent.then } : {}), status: 'waiting' });
    return attachChild(s, f, intent);
  }

  // ---- trial: rivals one after another, answers together ---------------------------------------

  const activeTrial = (f: FrameRecord): Trial | undefined => {
    const t = f.trials?.at(-1);
    return t && !t.deliveredAt ? t : undefined;
  };

  async function startTrial(s: Session, f: FrameRecord, intent: Extract<FrameIntent, { kind: 'trial' }>): Promise<void> {
    if ((await s.frames.list()).length >= config.limits.maxFrames) throw new RunFailure('frame limit');
    const trials = f.trials ?? [];
    const trial: Trial = {
      id: `${f.id}/T${trials.length + 1}`,
      for: intent.for,
      changes: intent.changes,
      worth: intent.worth,
      ...(intent.bar ? { bar: intent.bar } : {}),
      ...(intent.tier ? { tier: intent.tier } : {}),
      ...(intent.scope ? { scope: intent.scope } : {}),
      refs: intent.refs,
      line: intent.line,
      rivals: intent.rivals,
      startedAt: stamp(),
    };
    const upd = await s.frames.update(f.id, { status: 'waiting', trials: [...trials, trial] });
    const tier = trial.tier ?? config.models.child;
    await createLineLog(s.runDir, stamp).trial(f.id, trial, tier);
    await s.events.append({ type: 'trial', frame: f.id, trial: trial.id, rivals: trial.rivals.length, bets: trial.rivals.map((r) => r.bet), tier });
    return attachRival(s, upd);
  }

  async function attachRival(s: Session, f0: FrameRecord): Promise<void> {
    const f = await s.frames.get(f0.id);
    const trial = activeTrial(f);
    if (!trial) return;
    const run = await s.run.load();
    const kids = (await s.frames.list()).filter((c) => c.parent === f.id && c.descent?.trial?.id === trial.id);
    let child = kids.find((c) => !c.endedAt && !run.stack.includes(c.id));
    const tier = trial.tier ?? config.models.child;
    const refs = trial.refs.map((r) => resolveRef(s.runDir, run.workdir, r) ?? r);
    if (!child) {
      const index = trial.rivals.findIndex((_, i) => !kids.some((c) => c.descent?.trial?.index === i + 1));
      if (index < 0) return deliverTrial(s, f.id, trial.id);
      if ((await s.frames.list()).length >= config.limits.maxFrames) throw new RunFailure('frame limit');
      const rival = trial.rivals[index] as TrialRival;
      const of = trial.rivals.length;
      const descent: Descent = {
        bet: rival.bet,
        why: rival.why,
        for: trial.for,
        expect: rival.expect,
        changes: trial.changes,
        worth: trial.worth,
        ...(trial.bar ? { bar: trial.bar } : {}),
        from: 'context',
        readOnly: true,
        trial: { id: trial.id, index: index + 1, of },
      };
      child = await s.frames.create(
        { ...blankFrame('step', f.depth + 1, tier), parent: f.id, descent },
        (id) =>
          renderDescentHead({
            frameId: id,
            depth: f.depth + 1,
            parent: f.id,
            line: trial.line,
            bet: rival.bet,
            why: rival.why,
            for: trial.for,
            expect: rival.expect,
            changes: trial.changes,
            worth: trial.worth,
            ...(trial.bar ? { bar: trial.bar } : {}),
            from: 'context',
            readOnly: true,
            maxDepth: config.limits.maxDepth,
            ...(trial.scope ? { scope: trial.scope } : {}),
            refs,
            scratch: join(s.runDir, 'scratch', id),
            trial: { index: index + 1, of },
          }),
      );
      const took = await parentTook(s, f);
      await createLineLog(s.runDir, stamp).descent(f.id, child.id, descent, tier, took.text);
      await s.events.append({
        type: 'descent',
        frame: f.id,
        child: child.id,
        bet: rival.bet,
        from: 'context',
        readOnly: true,
        tier,
        trial: trial.id,
        rival: index + 1,
        of,
      });
    }
    await startChild(s, f, child, run, refs);
  }

  async function deliverTrial(s: Session, parentId: string, trialId: string): Promise<void> {
    const parent = await s.frames.get(parentId);
    const trial = parent.trials?.find((t) => t.id === trialId);
    if (!trial) return;
    const all = await s.frames.list();
    const kids = trial.rivals.map((_, i) => all.find((c) => c.parent === parentId && c.descent?.trial?.id === trialId && c.descent.trial.index === i + 1) as FrameRecord);
    const children = kids.map((k) => k.id);
    const done: Trial = { ...trial, deliveredAt: stamp(), children };
    await s.frames.update(parentId, {
      status: 'running',
      pending: { kind: 'trial', trial: trialId },
      restateDue: children.join(', '),
      trials: (parent.trials ?? []).map((t) => (t.id === trialId ? done : t)),
    });
    await createLineLog(s.runDir, stamp).trialDelivered(parentId, done, kids);
    await s.events.append({ type: 'trial_end', frame: parentId, trial: trialId, children, answered: kids.filter((k) => k.answer).length });
    const run = await s.run.load();
    await s.run.update({ stack: run.stack.filter((id) => !children.includes(id)) });
  }

  async function resumePush(s: Session, f: FrameRecord): Promise<void> {
    if (activeTrial(f)) return attachRival(s, f);
    const intent = await s.frames.intent(f.id);
    if (intent?.kind === 'push' || intent?.kind === 'descend') return attachChild(s, f, intent);
    await s.frames.update(f.id, { status: 'running', pending: { kind: 'resumed' } });
  }

  /**
   * What the parent took in with its own tools since its last stated frame: the built-in tool calls
   * after its last `state` event, and the context it grew since its anchor (a framing is clean when both are small).
   */
  async function parentTook(s: Session, f: FrameRecord): Promise<{ calls: number; text: string }> {
    const evs = await s.events.read({ frame: f.id, types: ['state', 'tool_call', 'usage'] });
    const lastState = evs.findLastIndex((e) => e.type === 'state');
    const calls = evs.slice(lastState + 1).filter((e) => e.type === 'tool_call' && e.builtin !== undefined).length;
    const usage = evs.findLast((e) => e.type === 'usage');
    const live = typeof usage?.contextTokens === 'number' ? usage.contextTokens : undefined;
    const since = live !== undefined ? Math.max(0, live - (f.anchor?.contextTokens ?? 0)) : undefined;
    return {
      calls,
      text: `${calls} tool call${calls === 1 ? '' : 's'}${since !== undefined ? `, ${since} tokens since its anchor` : ''}`,
    };
  }

  async function attachChild(s: Session, f: FrameRecord, intent: PushIntent): Promise<void> {
    const run = await s.run.load();
    const refs = intent.refs.map((r) => resolveRef(s.runDir, run.workdir, r) ?? r);
    let child = (await s.frames.list()).find(
      (c) => c.parent === f.id && c.kind === 'step' && c.status === 'pending' && !c.endedAt && !c.anchor && !run.stack.includes(c.id),
    );
    if (!child && intent.kind === 'descend') {
      const descent: Descent = {
        bet: intent.bet,
        why: intent.why,
        for: intent.for,
        expect: intent.expect,
        changes: intent.changes,
        worth: intent.worth,
        ...(intent.bar ? { bar: intent.bar } : {}),
        from: intent.from,
        readOnly: intent.readOnly,
        ...(intent.compared ? { compared: intent.compared } : {}),
        ...(intent.how ? { how: intent.how } : {}),
      };
      const tier = intent.tier ?? (intent.readOnly ? config.lead.inquiryTiers.survey : config.models.child);
      child = await s.frames.create(
        { ...blankFrame('step', f.depth + 1, tier), parent: f.id, descent },
        (id) =>
          renderDescentHead({
            frameId: id,
            depth: f.depth + 1,
            parent: f.id,
            line: intent.line,
            bet: intent.bet,
            why: intent.why,
            for: intent.for,
            expect: intent.expect,
            changes: intent.changes,
            worth: intent.worth,
            ...(intent.bar ? { bar: intent.bar } : {}),
            from: intent.from,
            readOnly: intent.readOnly,
            ...(intent.how ? { how: intent.how } : {}),
            maxDepth: config.limits.maxDepth,
            ...(intent.scope ? { scope: intent.scope } : {}),
            refs,
            scratch: join(s.runDir, 'scratch', id),
          }),
      );
      const took = await parentTook(s, f);
      await createLineLog(s.runDir, stamp).descent(f.id, child.id, descent, tier, took.text);
      await s.events.append({ type: 'descent', frame: f.id, child: child.id, bet: intent.bet, from: intent.from, readOnly: intent.readOnly, tier, ...(intent.compared ? { compared: intent.compared } : {}), ...(intent.how ? { how: intent.how } : {}) });
    } else if (!child && intent.kind === 'push') {
      let task: { id: string; title: string; path: string; summary: string; acceptance: string } | undefined;
      if (intent.task) {
        const t = await s.tasks.get(intent.task);
        task = { id: t.id, title: t.title, path: await s.tasks.path(t.id), summary: t.summary, acceptance: t.acceptance };
      }
      const taskConcepts = task ? ((await s.tasks.get(task.id)).concepts ?? []) : [];
      const conceptNames = [...new Set([...(intent.concepts ?? []), ...taskConcepts])];
      const map = createMapStore(s.runDir);
      const unknownNames = new Set(await map.unknown(conceptNames));
      const known = conceptNames.filter((n) => !unknownNames.has(n));
      const conceptsText = known.length > 0 ? await map.describe(known) : undefined;
      child = await s.frames.create(
        {
          ...blankFrame('step', f.depth + 1, intent.tier ?? config.models.frame),
          parent: f.id,
          ...(intent.task ? { task: intent.task } : {}),
          contract: {
            criteria: intent.criteria,
            then: intent.then,
            ...(intent.items ? { items: intent.items } : {}),
          },
          next: intent.next,
        },
        (id) =>
          renderStepHead({
            frameId: id,
            depth: f.depth + 1,
            parent: f.id,
            brief: intent.brief,
            criteria: intent.criteria,
            refs,
            ...(conceptsText ? { concepts: conceptsText } : {}),
            ...(task ? { task } : {}),
          }),
      );
    }
    if (!child) throw new Error('attachChild: no child');
    await startChild(s, f, child, run, refs, intent.kind === 'push' ? intent.task : undefined);
  }

  async function startChild(
    s: Session,
    f: FrameRecord,
    child0: FrameRecord,
    run: RunRecord,
    refs: string[],
    taskId?: string,
  ): Promise<void> {
    let child = child0;
    if (taskId) {
      const t = await s.tasks.update(taskId, { status: 'in-progress', frame: child.id }, f.id);
      await s.events.append({ type: 'task', frame: f.id, id: t.id, status: t.status, by: f.id });
    }
    if ((taskId || readOnlyOf(child)) && !child.baseline) {
      const baseline = await snapshot(s);
      if (baseline) child = await s.frames.update(child.id, { baseline });
    }
    await s.run.update({ stack: [...run.stack, child.id] });
    // From the log, not the run result: a push completed by `resumePush` has no run result.
    const usage = (await s.events.read({ frame: f.id, types: ['usage'] })).at(-1);
    const live = typeof usage?.contextTokens === 'number' ? usage.contextTokens : undefined;
    await frameStart(s, child);
    await s.events.append({
      type: 'push',
      frame: f.id,
      child: child.id,
      task: taskId,
      refs,
      ...(live !== undefined
        ? { contextTokens: live, sinceAnchor: Math.max(0, live - (f.anchor?.contextTokens ?? 0)) }
        : {}),
      ...(child.descent ? { toolCallsSinceState: (await parentTook(s, f)).calls } : {}),
      ...(child.baseline ? { baseline: child.baseline.tree } : {}),
    });
  }

  /** Paths changed in the work tree since the frame's baseline; [] when unavailable. */
  async function changedSince(s: Session, fr: FrameRecord): Promise<string[]> {
    if (!fr.baseline || !git.diffTrees) return [];
    try {
      const now = await snapshot(s);
      if (!now) return [];
      return (await git.diffTrees(fr.baseline.tree, now.tree)).files;
    } catch (e) {
      await s.events.append({ type: 'error', message: (e as Error).message, where: 'read-only check' });
      return [];
    }
  }

  /** Work-tree snapshot for a tasked child's evidence diff; undefined when unavailable or failed. */
  async function snapshot(s: Session): Promise<{ tree: string; at: string } | undefined> {
    if (!git.snapshot) return undefined;
    try {
      const tree = await git.snapshot(harnessPaths(s));
      return { tree, at: stamp() };
    } catch (e) {
      await s.events.append({ type: 'error', message: (e as Error).message, where: 'evidence' });
      return undefined;
    }
  }

  async function completeTask(s: Session, f: FrameRecord, intent: Extract<FrameIntent, { kind: 'complete' }>) {
    if (!f.task) return;
    const line = firstLine(intent.summary);
    if (intent.outcome === 'done') {
      await s.tasks.update(
        f.task,
        { appendEvidence: intent.summary, appendLog: `completed by ${f.id}; awaiting verdict` },
        f.id,
      );
    } else if (intent.outcome === 'partial') {
      await s.tasks.update(f.task, { appendLog: `partial: ${line}` }, f.id);
    } else {
      await s.tasks.update(f.task, { status: 'blocked', appendLog: line }, f.id);
    }
  }

  // ---- pop (§5.5) -----------------------------------------------------------------------------

  async function pop(
    s: Session,
    f: FrameRecord,
    outcome: Outcome,
    summary: string,
    extra: Partial<FrameRecord> = {},
  ): Promise<void> {
    const status: FrameRecord['status'] =
      outcome === 'done' || outcome === 'partial' || outcome === 'blocked' ? 'done' : outcome;
    const upd = await s.frames.update(f.id, { ...extra, status, outcome, endedAt: stamp() });
    await s.frames.setSummary(f.id, summary);
    if (upd.descent || upd.answer) await createLineLog(s.runDir, stamp).returned(upd, outcome, summary);
    await s.events.append({
      type: 'pop',
      frame: f.id,
      outcome,
      maxContextTokens: upd.maxContextTokens,
      requests: upd.requests,
      cycles: upd.cycles,
    });
    await finishPop(s, upd);
  }

  /** Hand the result to the parent, then remove F from the stack. Safe to repeat after a kill. */
  async function finishPop(s: Session, f: FrameRecord): Promise<void> {
    const run = await s.run.load();
    const stack = run.stack.filter((id) => id !== f.id);
    const parent = f.parent;
    if (parent && stack.includes(parent) && f.descent?.trial) {
      const pf = await s.frames.get(parent);
      const trial = pf.trials?.find((t) => t.id === f.descent?.trial?.id);
      if (trial && !trial.deliveredAt) {
        const kids = (await s.frames.list()).filter((c) => c.parent === parent && c.descent?.trial?.id === trial.id);
        const complete = trial.rivals.every((_, i) => kids.some((c) => c.descent?.trial?.index === i + 1 && c.endedAt));
        if (!complete) {
          await s.run.update({ stack });
          return;
        }
        await s.run.update({ stack });
        return deliverTrial(s, parent, trial.id);
      }
      await s.run.update({ stack });
      return;
    }
    if (parent && stack.includes(parent)) {
      const tasked = f.kind === 'step' && f.task !== undefined;
      if (tasked) f = await gatherEvidence(s, f, parent);
      await s.frames.update(parent, {
        status: 'running',
        pending: { kind: 'pop', child: f.id },
        ...(tasked && !f.verdict ? { awaitingVerdict: f.id } : {}),
        ...(f.descent ? { restateDue: f.id } : {}),
      });
    }
    await s.run.update({ stack });
  }

  /** Step evidence (§5.10): diff since the push, the criterion checks, the auto-accept decision.
   *  Idempotent: a frame with an evidence record is returned as is. Never throws. */
  async function gatherEvidence(s: Session, f: FrameRecord, parent: string): Promise<FrameRecord> {
    if (f.evidence) return f;
    try {
      const ev: Evidence = await collectEvidence({
        workdir,
        runDir: s.runDir,
        frame: f,
        git,
        exclude: harnessPaths(s),
        judge: config.judge,
        onCheck: async (r) => {
          await s.events.append({
            type: 'check',
            frame: f.id,
            child: f.id,
            n: r.n,
            exit: r.exit,
            timedOut: r.timedOut,
            ms: r.ms,
          });
        },
      });
      const decision = decideAutoAccept(f, ev, config.judge, workdir);
      const rel = `evidence/${f.id}/evidence.md`;
      const dir = join(s.runDir, 'evidence', f.id);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, 'evidence.md'), renderEvidence(ev, decision, config.judge) + '\n', 'utf8');
      await writeFile(join(dir, 'evidence.json'), JSON.stringify({ ...ev, decision }, null, 2) + '\n', 'utf8');
      const passed = ev.checks.filter((c) => !c.timedOut && c.exit === 0).length;
      const timedOut = ev.checks.filter((c) => c.timedOut).length;
      const diffFiles = 'files' in ev.diff ? ev.diff.files.length : null;
      f = await s.frames.update(f.id, {
        evidence: { path: rel, diffFiles, checks: ev.checks.length, passed, timedOut, auto: decision.result },
      });
      await s.events.append({
        type: 'evidence',
        frame: f.id,
        child: f.id,
        path: rel,
        diffFiles,
        checks: ev.checks.length,
        passed,
        timedOut,
        ms: ev.ms,
        auto: decision.result,
      });
      if (decision.result === 'accepted') {
        await s.events.append({ type: 'auto_accept', frame: parent, child: f.id, task: f.task, checks: ev.checks.length });
        await applyVerdict(s, {
          caller: parent,
          child: f,
          verdict: 'accept',
          reason: `auto-accept (harness): ${decision.reason}`,
          by: 'harness',
        });
        f = await s.frames.get(f.id);
        await commitStep(s);
      } else if (decision.result === 'refused') {
        await s.events.append({ type: 'auto_accept_refused', frame: parent, child: f.id, reason: decision.reason });
      }
    } catch (e) {
      await s.events
        .append({ type: 'error', frame: f.id, message: (e as Error).message, where: 'evidence' })
        .catch(() => undefined);
    }
    return f;
  }

  // ---- phase transitions ----------------------------------------------------------------------

  async function finishBackground(s: Session, bg: FrameRecord): Promise<void> {
    const summary = (await s.frames.summary(bg.id)) ?? '';
    const intent = await s.frames.intent(bg.id);
    if ((bg.outcome === 'done' || bg.outcome === 'partial') && intent?.kind === 'complete' && intent.charter) {
      await s.run.writeText('background.md', summary);
      const charter = renderCharter(intent.charter);
      await s.run.writeText('charter.md', charter);
      await s.events.append({ type: 'charter', source: 'survey', criteria: intent.charter.criteria.length, chars: charter.length });
      await s.run.update({ phase: 'main', charterSource: 'survey', ...(intent.next ? { rootNext: intent.next } : {}) });
      return;
    }
    await endRun(s, 'failed', summary || 'background frame failed');
  }

  async function finishRoot(s: Session, root: FrameRecord): Promise<void> {
    const summary = (await s.frames.summary(root.id)) ?? '';
    await endRun(s, root.outcome === 'done' ? 'done' : 'failed', summary);
  }

  async function endRun(s: Session, status: 'done' | 'failed', summary: string): Promise<void> {
    await s.run.update({ status, phase: 'finished', outcome: { status, summary } });
    await writeReport(s);
    const frames = await s.frames.list();
    const capViolations = (await s.events.read({ types: ['cap_exceeded'] })).length;
    await s.events.append({
      type: 'run_end',
      status,
      maxContextTokens: frames.reduce((m, f) => Math.max(m, f.maxContextTokens), 0),
      capViolations,
    });
    if (!deps.recordMetrics) return;
    try {
      await deps.recordMetrics(s.runDir);
    } catch (e) {
      await s.events.append({ type: 'error', message: (e as Error).message, where: 'metrics' });
    }
  }

  async function writeReport(s: Session): Promise<void> {
    if (!deps.renderReport) return;
    try {
      await s.run.writeText('report.md', await deps.renderReport(s.runDir));
    } catch (e) {
      await s.events.append({ type: 'error', message: (e as Error).message, where: 'report' });
    }
  }

  // ---- commit step (§5.9) ---------------------------------------------------------------------

  /** Paths under the workdir that belong to the harness: excluded from commits and snapshots. */
  function harnessPaths(s: Session): string[] {
    const exclude = ['.harness'];
    const rel = relative(workdir, resolve(deps.runsDir ?? runsDirFor(config, workdir))).replace(/\\/g, '/');
    if (rel && !rel.startsWith('..') && !isAbsolute(rel) && rel !== '.harness' && !rel.startsWith('.harness/')) {
      exclude.push(rel);
    }
    if (s.notifier.outbox) {
      const orel = relative(workdir, s.notifier.outbox).replaceAll('\\', '/');
      if (orel && !orel.startsWith('..') && !isAbsolute(orel)) exclude.push(orel);
    }
    return exclude;
  }

  async function commitStep(s: Session): Promise<void> {
    const pending = await s.tasks.uncommitted();
    if (pending.length === 0) return;
    const exclude = harnessPaths(s);
    for (const t of pending) {
      try {
        const sha = await git.commitAll({ subject: `${t.id}: ${t.title}`, body: await commitBody(s, t) }, exclude);
        if (sha) {
          await s.tasks.update(
            t.id,
            { commit: sha, appendEvidence: `commit ${sha}`, appendLog: `committed ${sha.slice(0, 7)} by harness` },
            'harness',
          );
          await s.events.append({ type: 'commit', task: t.id, sha });
        } else {
          await s.tasks.update(t.id, { commit: 'none', appendLog: 'nothing to commit' }, 'harness');
          await s.events.append({ type: 'commit_skipped', task: t.id });
        }
      } catch (e) {
        const msg = firstLine(((e as Error).message ?? '').replace(/^.*?\): /s, '') || (e as Error).message);
        await s.tasks.update(t.id, { appendLog: `commit failed: ${msg}` }, 'harness').catch(() => undefined);
        await s.events.append({ type: 'commit_failed', task: t.id, error: (e as Error).message });
      }
    }
  }

  /** A make answer: commit the work tree as the frame's increment. Returns the sha, or undefined. */
  async function commitAnswer(s: Session, f: FrameRecord, answer: Answer): Promise<string | undefined> {
    try {
      const sha = await git.commitAll(
        {
          subject: `${f.id}: ${firstLine(descentBet(f.descent) || f.state?.want || 'answer')}`,
          body: [...answer.happened.map((x) => `- ${x}`), ...(answer.surprise ? [`Surprise: ${answer.surprise}`] : []), `Left: ${answer.left}`, `Ground: ${answer.ground}`].join('\n'),
        },
        harnessPaths(s),
      );
      if (sha) {
        await s.events.append({ type: 'commit', frame: f.id, sha });
        return sha;
      }
      await s.events.append({ type: 'commit_skipped', frame: f.id });
    } catch (e) {
      await s.events.append({ type: 'commit_failed', frame: f.id, error: (e as Error).message });
    }
    return undefined;
  }

  async function commitBody(s: Session, t: Task): Promise<string> {
    if (t.frame) {
      const f = await s.frames.get(t.frame).catch(() => undefined);
      if (f?.verdict?.kind === 'accept') {
        const sum = await s.frames.summary(f.id);
        if (sum) return firstLine(sum);
      }
    }
    // task_update path: the evidence given in the call that set the task done
    const done = (await s.events.read({ types: ['task'] })).filter((e) => e.id === t.id && e.status === 'done');
    const given = done.at(-1)?.evidence;
    if (typeof given === 'string' && given.trim()) return firstLine(given.trim());
    return t.summary;
  }

  // ---- main loop ------------------------------------------------------------------------------

  async function markInterrupted(s: Session): Promise<RunRecord> {
    const run = await s.run.load();
    const bottom = run.stack.at(-1);
    if (bottom) {
      const f = await s.frames.get(bottom);
      if (f.status === 'running' || f.status === 'pending') {
        const p = f.pending;
        const pending: PendingInput = p && (p.kind === 'pop' || p.kind === 'answer' || p.kind === 'trial') ? p : { kind: 'resumed' };
        await s.frames.update(bottom, { status: 'pending', pending });
      }
    }
    return s.run.update({ status: 'interrupted' });
  }

  async function advance(s: Session, run: RunRecord): Promise<void> {
    if (run.phase === 'background') {
      if (questionsRun && !run.backgroundFrame) {
        await s.run.update({ phase: 'main' });
        return;
      }
      if (!run.backgroundFrame) {
        if (await charterFromPlan(s, run)) return;
        return startBackground(s, run);
      }
      return finishBackground(s, await s.frames.get(run.backgroundFrame));
    }
    if (run.phase === 'main') {
      if (!run.rootFrame) return startRoot(s, run);
      return finishRoot(s, await s.frames.get(run.rootFrame));
    }
    await endRun(s, 'failed', 'run has no remaining work');
  }

  async function drive(s: Session): Promise<RunRecord> {
    try {
      for (;;) {
        if (interruptRequested) {
          const rec = await markInterrupted(s);
          if (watchdogStop) await recordWatchdogStop(s, watchdogStop);
          return rec;
        }
        const run = await s.run.load();
        if (run.status !== 'running') return run;
        const bottom = run.stack.at(-1);
        if (!bottom) {
          await advance(s, run);
          continue;
        }
        const f = await s.frames.get(bottom);
        if (f.endedAt) await finishPop(s, f);
        else if (f.status === 'waiting') await resumePush(s, f);
        else if (!f.anchor && hasHeadTurn(f)) await headTurn(s, f);
        else await cycle(s, f);
      }
    } catch (e) {
      if (e instanceof RunFailure) {
        await endRun(s, 'failed', e.message);
        return s.run.load();
      }
      if (e instanceof ProviderIntegrityError) {
        await s.events.append({ type: 'error', message: e.message, where: 'provider_integrity' });
        await endRun(s, 'failed', e.message);
      }
      throw e;
    }
  }

  async function acquire(runDir: string): Promise<RunLock> {
    return RunLock.acquire(runDir, clock);
  }

  /** The terminal supervisor notice: an escalation, or the run's end. Never throws. */
  async function notifyEnd(s: Session, failure?: unknown): Promise<void> {
    if (!s.notifier.enabled) return;
    try {
      const run = await s.run.load();
      const runId = basename(s.runDir);
      const ctx = { runId, workdir, runDir: s.runDir };
      const frame = run.stack.at(-1);
      let body: NoticeBody;
      if (run.status === 'escalated') {
        const ids = await s.render.escalations.open();
        const id = ids.at(-1);
        const esc = id ? await s.render.escalations.get(id) : undefined;
        body = {
          kind: 'escalation',
          ...(esc?.frame || frame ? { frame: esc?.frame ?? frame } : {}),
          summary: `escalated ${id ?? '?'} (${esc?.frame ?? frame ?? '-'}): ${firstLine(esc?.question ?? '').trim()}`,
          ...(id ? { escalation: id, path: `${s.runDir}/escalations/${id}.md` } : {}),
          ...(esc ? { question: esc.question, options: esc.options } : {}),
          resume: resumeCommand(ctx, true),
        };
      } else {
        const stop = watchdogStop;
        let summary: string;
        if (failure) summary = `run stopped by an error: ${firstLine((failure as Error).message ?? String(failure)).trim()}`;
        else if (run.status === 'done' || run.status === 'failed') {
          summary = `run ${run.status}: ${firstLine(run.outcome?.summary ?? '').trim()}`;
        } else if (run.status === 'interrupted' && stop) {
          summary = `run interrupted by the watchdog: ${stop.rule} value=${formatWatchValue(stop.rule, stop.value)} threshold=${formatWatchValue(stop.rule, stop.threshold)}; resumable`;
        } else if (run.status === 'interrupted') summary = 'run interrupted; resumable';
        else summary = `run ${run.status}`;
        body = {
          kind: 'run_end',
          ...(frame ? { frame } : {}),
          summary,
          status: run.status,
          ...(failure ? { error: (failure as Error).message ?? String(failure) } : {}),
          ...(run.status === 'interrupted' || run.status === 'running' ? { resume: resumeCommand(ctx, false) } : {}),
        };
      }
      s.notifier.send(body);
    } catch (e) {
      try {
        await s.events.append({ type: 'error', message: (e as Error).message, where: 'notify' });
      } catch {
        /* never reaches the run */
      }
    }
  }

  async function guarded(s: Session): Promise<RunRecord> {
    let failure: unknown;
    try {
      s.watchdog.start();
      return await drive(s);
    } catch (e) {
      failure = e;
      throw e;
    } finally {
      activeRunner = undefined;
      s.watchdog.stop();
      await s.watchdog.finish((await s.run.load().catch(() => undefined))?.status ?? 'failed');
      await s.lock.release();
      await notifyEnd(s, failure);
      await s.notifier.flush();
    }
  }

  return {
    get runDir() {
      return currentRunDir;
    },

    async interrupt() {
      interruptRequested = true;
      await activeRunner?.interrupt();
    },

    async start(input) {
      await git.assertRepo();
      interruptRequested = false;
      watchdogStop = undefined;
      const source = input.kind === 'file' ? resolve(input.source) : input.source;
      const fileText = input.kind === 'file' ? await readFile(source, 'utf8') : undefined;
      const heading = fileText?.split('\n').find((l) => l.startsWith('# '));
      const slugSource = input.kind === 'text' ? input.source : (heading?.slice(2) ?? basename(source));
      const runsDir = deps.runsDir ?? runsDirFor(config, workdir);
      let id = runId(clock, slugSource);
      for (let n = 2; existsSync(join(runsDir, id)); n++) id = `${runId(clock, slugSource)}-${n}`;
      const runDir = join(runsDir, id);
      currentRunDir = runDir;
      const lock = await acquire(runDir);
      const s = open(runDir, lock);
      try {
        await s.run.create({
          schema: 1,
          id,
          status: 'running',
          phase: 'background',
          workdir,
          provider: deps.provider.id,
          input: { kind: input.kind, source },
          stack: [],
          config,
        });
        if (input.kind === 'text') {
          await s.run.writeText('goal.md', input.source);
        } else {
          await copyFile(source, join(runDir, 'input.md'));
          await s.run.writeText(
            'goal.md',
            (questionsRun
              ? `The goal is in ${runDir}/input.md (copied from ${source}).`
              : `Drive the plan in ${runDir}/input.md (copied from ${source}) to done.`) + (heading ? `\n\n${heading}\n` : '\n'),
          );
        }
        if (lock.staleReplaced) await s.events.append({ type: 'stale_lock', pid: lock.staleReplaced.pid });
        await s.events.append({ type: 'run_start', input: input.source, workdir, provider: deps.provider.id });
      } catch (e) {
        await lock.release();
        throw e;
      }
      return guarded(s);
    },

    async resume(opts) {
      if (!currentRunDir) throw new Error('resume: no run directory given');
      interruptRequested = false;
      watchdogStop = undefined;
      const lock = await acquire(currentRunDir);
      const s = open(currentRunDir, lock);
      try {
        s.watchdog.replay(await s.events.read());
        s.watchdog.resumed();
        const run = await s.run.load();
        if (run.status === 'done' || run.status === 'failed') {
          throw new Error(`run ${run.id} is ${run.status}; nothing to resume`);
        }
        if (lock.staleReplaced) await s.events.append({ type: 'stale_lock', pid: lock.staleReplaced.pid });
        for (const f of await s.frames.list()) {
          if (f.status !== 'running') continue;
          const p = f.pending;
          const pending: PendingInput = p && (p.kind === 'pop' || p.kind === 'answer' || p.kind === 'trial') ? p : { kind: 'resumed' };
          await s.frames.update(f.id, { status: 'pending', pending });
        }
        if (run.status === 'escalated') {
          if (!opts.answer) throw new Error('resume: --answer is required for an escalated run');
          const open_ = await s.render.escalations.open();
          const esc = open_.at(-1);
          if (!esc) throw new Error('resume: the run is escalated but no escalation is open');
          await s.render.escalations.answer(esc, opts.answer);
          const frame = (await s.render.escalations.get(esc)).frame;
          await s.frames.update(frame, { status: 'running', pending: { kind: 'answer', escalation: esc } });
        }
        await s.run.update({ status: 'running' });
      } catch (e) {
        await lock.release();
        throw e;
      }
      return guarded(s);
    },
  };
}
