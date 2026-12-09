import React, { useEffect, useState } from 'react';
import MonitoringSourceIndicator from '../components/MonitoringSourceIndicator.jsx';
import { Input, Select } from '../components/ui';
import AppLayout from '../components/layout/AppLayout.jsx';
import api from '../services/api.js';

export default function Servers() {
  const [servers, setServers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/servers')
      .then((res) => setServers(res.data.servers || []))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load servers'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppLayout title="Server Inventory">
      {loading ? (
        <div className="text-sm text-slate-500">Loading servers...</div>
      ) : error ? (
        <div className="p-4 rounded bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3">Hostname</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Private IP</th>
                <th className="px-4 py-3">OS</th>
                <th className="px-4 py-3">Spec</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Puppet</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {servers.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{s.hostname}</td>
                  <td className="px-4 py-3 capitalize">{s.role}</td>
                  <td className="px-4 py-3 font-mono text-xs">{s.private_ip}</td>
                  <td className="px-4 py-3">{s.os}</td>
                  <td className="px-4 py-3">{s.cpu} / {s.ram}</td>
                  <td className="px-4 py-3"><MonitoringSourceIndicator source={s.source} /></td>
                  <td className="px-4 py-3">{s.puppet_managed ? 'Managed' : 'Manual'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppLayout>
  );
}
