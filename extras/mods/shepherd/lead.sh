#!/bin/sh
# The Shepherd: a Claude Code conversation for one space, briefed by LEAD.md, allowed to run
# `shepherd` (workers, watchers, alerts) without asking. A shell stays when Claude exits, so
# the Shepherd tab (and the space's watchers) stay until the tab is closed.
space="$1"; root="$2"
here="$(cd "$(dirname "$0")" && pwd)"
export SHEPHERD_SPACE="$space" PATH="$here:$PATH"
cd "$root" 2>/dev/null || cd "$HOME"
brief="$(sed -e "s|{{ROOT}}|$root|g" "$here/LEAD.md")"
claude -n "Shepherd" --append-system-prompt "$brief" --allowedTools "Bash(shepherd:*)"
echo "The Shepherd ended. Run: claude --continue  (or close this tab to switch the space off)."
exec "${SHELL:-/bin/zsh}" -li
