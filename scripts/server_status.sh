#!/bin/bash
# ==============================================================================
# Script: server_status.sh
# Purpose: Collects runtime telemetry across daemons on Application Server (int333-application)
# Course: INT333 Advanced Configuration Management
# ==============================================================================

echo "=========================================================="
echo "Application Node System Telemetry Snapshot"
echo "Hostname: $(hostname)"
echo "Internal IP: $(hostname -I | awk '{print $1}')"
echo "Uptime: $(uptime -p)"
echo "Timestamp: $(date -u)"
echo "=========================================================="

echo "--- Managed Service States ---"
for svc in apache2 mysql puppet; do
    if systemctl is-active --quiet "$svc"; then
        echo "  [ACTIVE]   $svc.service is running"
    else
        echo "  [INACTIVE] $svc.service is stopped"
    fi
done

echo ""
echo "--- Listening Network Ports (Target Daemons) ---"
ss -tulpn | grep -E '(80|3306|puppet)' || echo "  No matching ports found"

echo ""
echo "--- Memory & Storage Allocation ---"
free -h | awk 'NR==1 || NR==2'
df -h / | awk 'NR==1 || NR==2'
echo "=========================================================="
