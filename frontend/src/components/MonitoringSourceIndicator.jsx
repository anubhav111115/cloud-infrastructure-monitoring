import React from 'react';

export default function MonitoringSourceIndicator({ source }) {
  const value = (source || 'unknown').toLowerCase();

  const isLive = value === 'live' ||
    value === 'live_remote' ||
    value.includes('live_ec2');

  const isMock = value === 'mock' ||
    value === 'live_fixture' ||
    value.includes('fixture');

  const label = isLive
    ? 'Live Monitoring Mode'
    : isMock
      ? 'Mock Monitoring Mode'
      : 'Monitoring Source Unknown';

  const colors = isLive
    ? 'bg-green-50 text-green-700 border-green-200'
    : isMock
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-yellow-50 text-yellow-800 border-yellow-200';

  return (
    <span className={`text-xs px-2.5 py-1 rounded-full border ${colors}`}>
      {label}
    </span>
  );
}
