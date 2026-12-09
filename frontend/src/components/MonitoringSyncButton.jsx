// src/components/MonitoringSyncButton.jsx
import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../services/api.js';
import MonitoringSourceIndicator from './MonitoringSourceIndicator.jsx';

export default function MonitoringSyncButton() {
  const { hasPermission } = useAuth();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  if (!hasPermission('monitoring:sync')) return null;

  const handleSync = async () => {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const res = await api.post('/monitoringSync');
      setResult(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Sync failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4">
      <button
        onClick={handleSync}
        disabled={loading}
        className="px-4 py-2 bg-primary text-white rounded hover:bg-primary-dark disabled:opacity-50"
      >
        {loading ? 'Syncing…' : 'Sync Monitoring'}
      </button>
      {error && (
        <div className="mt-2 p-2 bg-red-50 border border-red-200 text-sm text-red-700 rounded">{error}</div>
      )}
      {result && (
        <div className="mt-2 p-2 bg-green-50 border border-green-200 text-sm text-green-700 rounded">
          Sync completed. Servers inserted: {result.serversInserted || 0}, updated: {result.serversUpdated || 0}
        </div>
      )}
    </div>
  );
}
