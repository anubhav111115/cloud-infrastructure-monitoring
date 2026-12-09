import React, { useEffect, useState } from 'react';
import AppLayout from '../components/layout/AppLayout.jsx';
import api from '../services/api.js';

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    api.get('/audit/logs').then((res) => setLogs(res.data.logs || [])).catch(() => {});
  }, []);

  return (
    <AppLayout title="Security & Activity Audit Logs">
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">IP</th>
              <th className="px-4 py-3">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="px-4 py-3 font-mono text-xs font-medium">{l.action}</td>
                <td className="px-4 py-3">{l.email || 'System'}</td>
                <td className="px-4 py-3 font-mono text-xs">{l.ip_address}</td>
                <td className="px-4 py-3 text-slate-500">{new Date(l.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppLayout>
  );
}
