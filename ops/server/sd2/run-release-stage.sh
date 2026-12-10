#!/usr/bin/env bash
# Wrap the existing build/stage command. Keep the old timers until the engine hands off writers.
set -euo pipefail
timers=()
for name in sd2-video-delivery sd2-feedback-delivery sd2-credit-delivery sd2-backup; do
  if systemctl is-active --quiet "$name.timer"; then timers+=("$name.timer"); fi
done
restore() {
  local result=$?
  trap - EXIT
  if ((${#timers[@]})); then systemctl start "${timers[@]}" || result=1; fi
  exit "$result"
}
trap restore EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
"$@"
