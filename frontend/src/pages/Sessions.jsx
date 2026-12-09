import React, { useEffect, useState } from 'react';
import AppLayout from '../components/layout/AppLayout.jsx';
import api from '../services/api.js';

export default function Sessions() {
  const [sessions, setSessions] = useState([]);

  const loadSessions = () => {
    api.get('/sessions').then((res) => setSessions(res.data.sessions || [])).catch(() => {});
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const revoke = async (id) => {
    await api.delete(`/sessions/${id}`);
    loadSessions();
  };

  return (
    <AppLayout title="Active & Historical Sessions">
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">IP</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {sessions.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3">{s.email}</td>
                <td className="px-4 py-3 font-mono text-xs">{s.ip_address}</td>
                <td className="px-4 py-3">{s.is_revoked ? `Revoked (${s.revoked_reason || 'manual'})` : 'Active'}</td>
                <td className="px-4 py-3">
                  {!s.is_revoked && (
                    <button onClick={() => revoke(s.id)} className="text-xs px-2.5 py-1 bg-red-600 text-white rounded">
                      Revoke
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppLayout>
  );
}
