#!/bin/bash
# ==============================================================================
# Helper Script: force_check.sh
# Purpose: Safely injects an immediate active check into Nagios external command pipe
# ==============================================================================

HOST="${1:-appserver}"
SVC="${2:-HTTP Web Server}"
NOW=$(date +%s)
CMD="[${NOW}] SCHEDULE_FORCED_SVC_CHECK;${HOST};${SVC};${NOW}"

echo "Injecting command to /usr/local/nagios/var/rw/nagios.cmd: $CMD"
printf "%s\n" "$CMD" | sudo tee /usr/local/nagios/var/rw/nagios.cmd > /dev/null
echo "Done."
