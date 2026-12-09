import React, { useEffect, useState } from 'react';
import AppLayout from '../components/layout/AppLayout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../services/api.js';

export default function Incidents() {
  const { hasPermission } = useAuth();
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadIncidents = () => {
    api.get('/incidents')
      .then((res) => setIncidents(res.data.incidents || []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadIncidents();
  }, []);

  const handleResolve = async (id) => {
    await api.put(`/incidents/${id}/resolve`, { notes: 'Resolved from UI' });
    loadIncidents();
  };

  return (
    <AppLayout title="Incidents">
      {loading ? (
        <div className="text-sm text-slate-500">Loading incidents...</div>
      ) : incidents.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-6 text-sm text-slate-500">No incidents recorded.</div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Notes</th>
                {hasPermission('incidents:write') && <th className="px-4 py-3">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {incidents.map((inc) => (
                <tr key={inc.id}>
                  <td className="px-4 py-3 font-medium">#{inc.id}</td>
                  <td className="px-4 py-3">{inc.severity}</td>
                  <td className="px-4 py-3">{inc.status}</td>
                  <td className="px-4 py-3 text-slate-600">{inc.notes}</td>
                  {hasPermission('incidents:write') && (
                    <td className="px-4 py-3">
                      {inc.status !== 'RESOLVED' && (
                        <button
                          onClick={() => handleResolve(inc.id)}
                          className="px-2.5 py-1 text-xs bg-secondary text-white rounded hover:bg-teal-700"
                        >
                          Resolve
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppLayout>
  );
}
