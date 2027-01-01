#!/bin/sh
# A watcher (sub-shepherd): runs Copilot with BRIEF.md while its space (and its folder, if scoped) is on.
# Each Copilot run is one prompt (billed per prompt); runs are capped per day in config.json.
space="$1"; scope="$2"
here="$(cd "$(dirname "$0")" && pwd)"
[ -n "$space" ] || { echo "usage: sub-shepherd.sh <space id> [folder]"; exit 2; }
export SHEPHERD_SPACE="$space" SHEPHERD_SCOPE="$scope" SHEPHERD_ROLE=watcher PATH="$here:$PATH"
mkdir -p "$HOME/.local/state/shepherd" && cd "$HOME/.local/state/shepherd" || exit 1
model=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("model","claude-haiku-4.5"))' "$here/config.json")
while python3 "$here/shepherd" wanted "$space" $scope 2>>"$HOME/.local/state/shepherd/watcher.log"; do
  if ! python3 "$here/shepherd" budget "$space"; then
    echo "Watcher: today's run limit is used up (config.json maxRunsPerDay). Checking again in 15 minutes."
    sleep 900
    continue
  fi
  SHEPHERD_RUN="$(date +%s)"; export SHEPHERD_RUN
  printf '\n── Watcher run%s, %s ──\n' "${scope:+ for $scope}" "$(date '+%H:%M')"
  copilot -p "$(cat "$here/BRIEF.md")" --model "$model" \
    --allow-tool 'shell(shepherd-watch:*)' --deny-tool 'write' \
    --no-ask-user --no-custom-instructions --disable-builtin-mcps --no-auto-update
  sleep 20
done
echo "Watcher off."
