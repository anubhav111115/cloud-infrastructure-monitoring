import React, { useEffect, useState } from 'react';
import AppLayout from '../components/layout/AppLayout.jsx';
import api from '../services/api.js';

export default function RolesPermissions() {
  const [roles, setRoles] = useState([]);

  useEffect(() => {
    api.get('/roles').then((res) => setRoles(res.data.roles || [])).catch(() => {});
  }, []);

  return (
    <AppLayout title="Roles & Permissions">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {roles.map((r) => (
          <div key={r.id} className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="font-semibold text-slate-900">{r.name}</h2>
            <ul className="mt-3 space-y-1 text-xs text-slate-600">
              {(r.permissions || []).map((p) => (
                <li key={p} className="font-mono">{p}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </AppLayout>
  );
}
