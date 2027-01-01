#!/bin/sh
# The Tutor: a Claude Code conversation for one space, briefed by TUTOR.md, opened in a window (⌘⌥T).
root="$1"
here="$(cd "$(dirname "$0")" && pwd)"
cd "$root" 2>/dev/null || cd "$HOME"
brief="$(sed -e "s|{{ROOT}}|$root|g" "$here/TUTOR.md")"
claude -n "Tutor" --ide --append-system-prompt "$brief"
echo "The Tutor ended. Run: claude --continue  (or close this window)."
exec "${SHELL:-/bin/zsh}" -li
