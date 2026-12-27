#!/bin/sh
set -eu
# The helper checks smtp-inbound-ready and the full outbound rules in one snapshot.
exec /usr/bin/timeout --kill-after=3s 50s /opt/dx-youxiang/runtime/node/bin/node \
  /opt/dx-youxiang/current/scripts/monitor.mjs
