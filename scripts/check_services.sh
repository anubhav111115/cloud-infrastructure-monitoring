#!/bin/bash
# ==============================================================================
# Script: check_services.sh
# Purpose: Quick health-check runner executed from Management Server (int333-management)
# Course: INT333 Advanced Configuration Management
# ==============================================================================

set -e

TARGET_IP="172.31.39.58"
NAGIOS_PLUGINS="/usr/local/nagios/libexec"

echo "=========================================================="
echo "Nagios Core Active Service Health Check"
echo "Target: Application Server ($TARGET_IP)"
echo "Timestamp: $(date -u)"
echo "=========================================================="

echo -n "[1/3] Testing ICMP Ping... "
if $NAGIOS_PLUGINS/check_ping -H $TARGET_IP -w 100.0,20% -c 500.0,60% -p 3 > /tmp/ping.out 2>&1; then
    echo "OK"
    cat /tmp/ping.out
else
    echo "CRITICAL"
    cat /tmp/ping.out || true
fi

echo ""
echo -n "[2/3] Testing Apache HTTP (Port 80)... "
if $NAGIOS_PLUGINS/check_http -I $TARGET_IP > /tmp/http.out 2>&1; then
    echo "OK"
    cat /tmp/http.out
else
    echo "CRITICAL"
    cat /tmp/http.out || true
fi

echo ""
echo -n "[3/3] Testing MySQL Socket (Port 3306)... "
if $NAGIOS_PLUGINS/check_tcp -H $TARGET_IP -p 3306 > /tmp/tcp.out 2>&1; then
    echo "OK"
    cat /tmp/tcp.out
else
    echo "CRITICAL"
    cat /tmp/tcp.out || true
fi

echo "=========================================================="
rm -f /tmp/ping.out /tmp/http.out /tmp/tcp.out
