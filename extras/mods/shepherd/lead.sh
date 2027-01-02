#!/bin/sh
# The Shepherd: a Claude Code conversation for one space, briefed by LEAD.md, allowed to run
# `shepherd` (workers, watchers, alerts) without asking. A shell stays when Claude exits, so
# the Shepherd tab (and the space's watchers) stay until the tab is closed.
space="$1"; root="$2"
# A space made by New space starts this before its id is known here: read it from the terminal's labels.
if [ -z "$space" ] && [ -n "$HC_TERMINAL_ID" ]; then
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    space="$(hc get "$HC_TERMINAL_ID" --json 2>/dev/null | python3 -I -c 'import json,sys; print((json.load(sys.stdin).get("labels") or {}).get("herdr.space",""))' 2>/dev/null)"
    [ -n "$space" ] && break; sleep 0.5
  done
fi
here="$(cd "$(dirname "$0")" && pwd)"
export SHEPHERD_SPACE="$space" PATH="$here:$PATH"
cd "$root" 2>/dev/null || cd "$HOME"
brief="$(sed -e "s|{{ROOT}}|$root|g" "$here/LEAD.md")"
claude -n "Shepherd" --append-system-prompt "$brief" --allowedTools "Bash(shepherd:*)" "mcp__playwright"
echo "The Shepherd ended. Run: claude --continue  (or close this tab to switch the space off)."
exec "${SHELL:-/bin/zsh}" -li
