# Decisions log

Routine choices taken during autonomous work. When a non-blocking question
comes up mid-task, an autonomous worker makes the reasonable call, logs it
here as one line, and continues — surfacing the log at the end of the task.
This is the rehydration source for "why did it do X?" that isn't in the
agenda (which holds user intent only). Newest first.

`- {date} — {task/item id}: {the choice} — {one-line why}`
- 2026-08-29 interactive-tui: TUI loads/actions run synchronously in Update (tiny local file store) instead of tea.Cmd round trips; deviation from the spark async pattern, noted in code.
- 2026-08-29 interactive-tui: factored approve/close/sweep-sort out of internal/cli into the backlog domain (transitions.go, sort.go) so CLI and TUI share one transition path; CLI behavior/exit codes unchanged (suite green).
- 2026-08-29 interactive-tui: action keys a=approve d=done x=discard X=remove; destructive ones y/n-confirm in the status line.
