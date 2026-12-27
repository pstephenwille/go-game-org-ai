#!/bin/sh
# Posts the cost in a process of its own, so that no response waits for GitHub
# and the comment still appears when the session is closed right after a merge.
event="$(cat)"
mkdir -p "$CLAUDE_PLUGIN_DATA"
printf '%s' "$event" |
  nohup node "$CLAUDE_PLUGIN_ROOT/hooks/post-agent-cost.mjs" \
    >>"$CLAUDE_PLUGIN_DATA/post-agent-cost.log" 2>&1 &
