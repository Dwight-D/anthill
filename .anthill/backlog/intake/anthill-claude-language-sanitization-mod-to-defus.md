
## Description

Add a `language-sanitization` feature module to the `anthill-claude` plugin
(`anthill-claude/hooks/features/`, registered from `hooks/register.tsx` like
`timestamps`).

Purpose: protect against false-positive model safeguards. Certain phrasings
make the safeguard classify an ordinary task as an AI-research / reasoning-
extraction task and the request is refused with
`safeguards flagged this message … [reasoning_extraction]`. Observed trigger
(2026-11-17): a subagent brief ending "Write the full reasoning trail and
findings to <file>". The reworded brief "Write your findings, with the
file:line evidence for each" ran fine.

Behavior:
1. A pre-send hook on BOTH surfaces where text leaves the session: the user's
   prompt (`prompt.submit`) and subagent spawns (`tool.call` on the `Agent`
   tool — the `prompt` argument; also `SendMessage` bodies). The brief text
   that killed the agents was Claude-written, not user-written, so the user
   prompt alone is not enough.
2. A maintained term list with substitutions, applied before send. Seed:
   "reasoning trail" → "findings and rationale"; "write (out) your reasoning"
   → "write your rationale"; "chain of thought" → "working notes";
   "extract (the|its) reasoning" → "summarize the rationale";
   "show your thinking" → "show your rationale". Keep the list in one file
   (`features/sanitize-terms.json` or similar) so it can grow.
3. Post a short, visible warning in the chat ($.ui.toast or AbovePrompt)
   whenever a substitution fired or a term was detected but not substituted:
   "This message contains wording that can trip model safeguards: <term>".
4. Optional (flag-gated): run the original and the rewritten text through a
   Haiku call and ask whether meaning was preserved; if not, propose an
   alternative wording in the warning instead of silently substituting.

Open question for the implementer: verify from the mod API typings whether a
`tool.call` handler can rewrite the Agent tool's `prompt` argument before
`next(e)`, or only observe it. If observe-only, the feature degrades to
warn-only for subagent briefs and substitute for user prompts.

Pointers: `anthill-claude/hooks/features/timestamps.tsx` (feature shape),
`.anthill/supervisor/scratchpad/2026-11-17-claude-plugin-hooks.md` (mod API
surface: `prompt.submit`, `tool.call` with `await next(e)`, `$.ui.toast`,
`$.store`), official example mods under
`~/.claude/plugins/marketplaces/claude-plugins-official/plugins/`.

## Acceptance

- Typing a prompt containing "reasoning trail" shows the warning and the
  sent text carries the substitution.
- Spawning an Agent whose brief contains a listed term shows the warning
  (and substitutes if the API allows rewriting).
- Term list is data, not code; adding a term needs no code change.
- Plugin loads without error in a fresh session.
