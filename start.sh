#!/bin/sh
# Start the multiplayer relay (restarted if it ever stops), then nginx in the foreground.
(
  while true; do
    node /opt/relay/relay.js
    echo "relay stopped, restarting in 1 s" >&2
    sleep 1
  done
) &
exec /docker-entrypoint.sh nginx -g 'daemon off;'
