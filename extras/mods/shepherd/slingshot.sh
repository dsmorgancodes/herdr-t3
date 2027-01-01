#!/bin/sh
# The Slingshot: one Copilot run for one stopped agent. Works out what went wrong and a course of
# action, reports it, and ends. It can't type into the agent; the person restarts it from the panel.
space="$1"; agent="$2"; alert="$3"
here="$(cd "$(dirname "$0")" && pwd)"
export SHEPHERD_SPACE="$space" SLINGSHOT_AGENT="$agent" SLINGSHOT_ALERT="$alert" PATH="$here:$PATH"
cd "$HOME/.local/state/shepherd" || exit 1
model=$(python3 -c 'import json,sys; m=json.load(open(sys.argv[1])).get("slingshotModel"); print(m or "")' "$here/config.json")
printf '── Slingshot for %s, %s ──\n' "$agent" "$(date '+%H:%M')"
brief="$(sed "s/{{AGENT}}/$agent/g" "$here/SLINGSHOT.md")"
if [ -n "$model" ]; then set -- --model "$model"; else set --; fi
copilot -p "$brief" "$@" \
  --allow-tool 'shell(slingshot:*)' --deny-tool 'write' \
  --no-ask-user --no-custom-instructions --disable-builtin-mcps --no-auto-update
sleep 3
