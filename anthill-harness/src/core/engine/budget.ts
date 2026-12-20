import type { HarnessConfig } from '../../config.ts';
import type { AgentEvent } from '../provider.ts';

export interface BudgetLimits {
  cap: number;
  soft: number;
  hard: number;
}
export type BudgetAction = 'none' | 'soft' | 'hard';

/** Limits for a frame: soft = floor(cap × softRatio), hard = floor(cap × hardRatio) (§8). */
export function budgetLimits(budget: HarnessConfig['budget'], cap: number = budget.cap): BudgetLimits {
  return {
    cap,
    soft: Math.floor(cap * budget.softRatio),
    hard: Math.floor(cap * budget.hardRatio),
  };
}

/** Delegate limits: cap = min(requested ?? delegateCap, delegateCap). */
export function delegateLimits(budget: HarnessConfig['budget'], requested?: number): BudgetLimits {
  return budgetLimits(budget, Math.min(requested ?? budget.delegateCap, budget.delegateCap));
}

/** Tracks one run's context usage. Each of soft and hard fires once. */
export class BudgetGuard {
  private maxSeen = 0;
  private over = 0;
  private softFired = false;
  private hardFired = false;

  constructor(readonly limits: BudgetLimits) {}

  /** Feed one usage event; returns the action to take now. */
  observe(e: Extract<AgentEvent, { type: 'usage' }>): BudgetAction {
    const ctx = e.contextTokens;
    this.maxSeen = Math.max(this.maxSeen, ctx);
    if (ctx > this.limits.cap) this.over += 1;
    if (ctx >= this.limits.hard && !this.hardFired) {
      this.hardFired = true;
      return 'hard';
    }
    if (ctx >= this.limits.soft && !this.softFired) {
      this.softFired = true;
      return 'soft';
    }
    return 'none';
  }

  /** Max contextTokens observed. */
  get max(): number {
    return this.maxSeen;
  }

  /** Count of observations with contextTokens > cap. */
  get overCap(): number {
    return this.over;
  }

  /** Highest threshold reached so far. */
  get reached(): BudgetAction {
    return this.hardFired ? 'hard' : this.softFired ? 'soft' : 'none';
  }
}
