#!/bin/bash
# ==============================================================================
# Helper Script: nagios_status.sh
# Purpose: Reads Nagios status.dat and reports service state for a host/service
# Usage: ./nagios_status.sh <host_name> <service_description>
# ==============================================================================

HOST="${1:-appserver}"
SVC="${2}"

STATUS_FILE="/usr/local/nagios/var/status.dat"

if [ -z "$SVC" ]; then
    # Host status only
    awk -v h="$HOST" '
        /hoststatus {/ { block="" }
        { block = block $0 "\n" }
        /}/ {
            if (block ~ "host_name=" h "\n") {
                n=split(block, lines, "\n")
                for(i=1;i<=n;i++) {
                    if (lines[i] ~ /current_state=|plugin_output=|state_type=|last_state_change=/) print lines[i]
                }
            }
        }
    ' "$STATUS_FILE"
else
    awk -v h="$HOST" -v s="$SVC" '
        /servicestatus {/ { block="" }
        { block = block $0 "\n" }
        /}/ {
            if (block ~ "host_name=" h "\n" && block ~ "service_description=" s "\n") {
                n=split(block, lines, "\n")
                for(i=1;i<=n;i++) {
                    if (lines[i] ~ /service_description=|current_state=|state_type=|current_attempt=|max_attempts=|plugin_output=/) print lines[i]
                }
            }
        }
    ' "$STATUS_FILE"
fi
