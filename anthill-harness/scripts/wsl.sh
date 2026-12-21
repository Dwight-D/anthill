#!/usr/bin/env bash
# Run the harness inside WSL. Usage: wsl.sh doctor | sync | <harness CLI args...>
# Keeps a WSL-side copy of the harness (own node_modules), runs through the interactive zsh PATH,
# scrubs API-key env vars, defaults --log-dir to /mnt/e for run/resume.
set -eu

SRC="${HARNESS_WSL_SRC:-/mnt/e/Dev/frameworks/anthill/anthill-harness}"
DEST="${HARNESS_WSL_COPY:-$HOME/code/anthill-harness-wsl}"
LOG_DIR="${HARNESS_WSL_LOG_DIR:-/mnt/e/Dev/harness-runs}"

# Re-enter through the interactive zsh so node and claude are on PATH.
if [ -z "${HARNESS_WSL_INNER:-}" ]; then
  export HARNESS_WSL_INNER=1
  exec zsh -i -c 'exec bash "$0" "$@"' "$0" "$@"
fi

unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN CLAUDE_CODE_OAUTH_TOKEN

RSYNC_OPTS=(-a --delete --exclude node_modules --exclude .git)

sync_copy() {
  mkdir -p "$DEST"
  rsync "${RSYNC_OPTS[@]}" "$SRC"/ "$DEST"/
  local stamp="$DEST/node_modules/.lock-stamp" want
  want="$(sha256sum "$DEST/package-lock.json" | cut -d' ' -f1)"
  if [ ! -d "$DEST/node_modules" ] || [ "$(cat "$stamp" 2>/dev/null)" != "$want" ]; then
    (cd "$DEST" && npm ci)
    echo "$want" > "$stamp"
  fi
}

doctor() {
  local rc=0
  echo "node:   $(node --version)"
  echo "claude: $(claude --version)"
  mkdir -p "$DEST"
  local diff
  diff="$(rsync "${RSYNC_OPTS[@]}" --dry-run --itemize-changes "$SRC"/ "$DEST"/ | grep -v '^\.d' || true)"
  if [ -z "$diff" ]; then echo "sync:   in sync"; else echo "sync:   OUT OF SYNC (run: wsl.sh sync)"; echo "$diff" | head -10; rc=1; fi
  local stamp="$DEST/node_modules/.lock-stamp"
  if [ -f "$DEST/package-lock.json" ] && [ "$(cat "$stamp" 2>/dev/null)" = "$(sha256sum "$DEST/package-lock.json" | cut -d' ' -f1)" ]; then
    echo "deps:   node_modules matches package-lock.json"
  else
    echo "deps:   node_modules missing or stale (run: wsl.sh sync)"; rc=1
  fi
  if [ -d "$DEST/node_modules" ] && [ -f "$DEST/scripts/wsl-auth-probe.ts" ]; then
    local out
    out="$(cd "$DEST" && npx tsx scripts/wsl-auth-probe.ts)" || true
    echo "auth:   $out"
    case "$out" in
      *'"apiKeySource":"none"'*) ;;
      *'"error"'*) echo "auth:   SDK init probe unavailable; falling back to claude auth status"; claude auth status || true; rc=1 ;;
      *) echo "auth:   apiKeySource is not none"; rc=1 ;;
    esac
  else
    echo "auth:   probe not runnable (sync first)"; rc=1
  fi
  return $rc
}

cmd="${1:-}"
case "$cmd" in
  doctor) doctor ;;
  sync) sync_copy ;;
  "") echo "usage: wsl.sh doctor | sync | run|status|metrics|resume|answer|watch [args]" >&2; exit 2 ;;
  *)
    sync_copy
    args=("$@")
    # --goal-file paths are relative to the caller's directory; the CLI runs in $DEST.
    for i in "${!args[@]}"; do
      if [ "${args[$i]}" = --goal-file ] && [ -n "${args[$((i+1))]:-}" ]; then
        case "${args[$((i+1))]}" in /*) ;; *) args[$((i+1))]="$PWD/${args[$((i+1))]}" ;; esac
      fi
    done
    if [ "$cmd" = run ] || [ "$cmd" = resume ]; then
      has=0; for a in "$@"; do [ "$a" = --log-dir ] && has=1; done
      [ "$has" = 1 ] || args+=(--log-dir "$LOG_DIR")
    fi
    cd "$DEST" && exec npx tsx src/cli.ts "${args[@]}"
    ;;
esac
