import React, { useEffect, useState } from 'react';
import MonitoringSourceIndicator from '../components/MonitoringSourceIndicator.jsx';
import { Input, Select } from '../components/ui';
import AppLayout from '../components/layout/AppLayout.jsx';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function Services() {
  const { hasPermission } = useAuth();
  const [services, setServices] = useState([]);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/services')
      .then((res) => setServices(res.data.services || []))
      .finally(() => setLoading(false));
  }, []);

  const triggerCheck = async (id) => {
    try {
      const res = await api.post(`/services/${id}/force-check`);
      setNotice(res.data.message);
    } catch (err) {
      setNotice(err.response?.data?.message || 'Force check failed');
    }
  };

  return (
    <AppLayout title="Monitored Services">
      {notice && <div className="mb-4 p-3 rounded bg-sky-50 border border-sky-200 text-sm text-sky-800">{notice}</div>}
      {loading ? (
        <div className="text-sm text-slate-500">Loading services...</div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">State</th>
                <th className="px-4 py-3">Latency</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Output</th>
                {hasPermission('infrastructure:check') && <th className="px-4 py-3">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {services.map((svc) => (
                <tr key={svc.id}>
                  <td className="px-4 py-3 font-medium">{svc.name}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      svc.state === 'OK' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {svc.state}
                    </span>
                  </td>
                  <td className="px-4 py-3">{svc.response_time_ms} ms</td>
                  <td className="px-4 py-3"><MonitoringSourceIndicator source={svc.source} /></td>

                    <td className="px-4 py-3 text-slate-600">{svc.output}</td>
                  {hasPermission('infrastructure:check') && (
                    <td className="px-4 py-3">
                      <button
                        onClick={() => triggerCheck(svc.id)}
                        className="px-2.5 py-1 text-xs bg-primary text-white rounded hover:bg-sky-700"
                      >
                        Force Check
                      </button>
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
