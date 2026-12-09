import React, { useEffect, useState } from 'react';
import MonitoringSourceIndicator from '../components/MonitoringSourceIndicator.jsx';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import AppLayout from '../components/layout/AppLayout.jsx';
import api from '../services/api.js';

export default function Dashboard() {
  const [servers, setServers] = useState([]);
  const [services, setServices] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get('/servers'),
      api.get('/services'),
      api.get('/incidents'),
      api.get('/metrics/snapshots'),
    ])
      .then(([srv, svc, inc, snap]) => {
        setServers(srv.data.servers || []);
        setServices(svc.data.services || []);
        setIncidents(inc.data.incidents || []);
        setSnapshots(snap.data.snapshots || []);
      })
      .catch((err) => setError(err.response?.data?.message || 'Failed to load monitoring data'))
      .finally(() => setLoading(false));
  }, []);

  const okCount = services.filter((s) => s.state === 'OK').length;
  const critCount = services.filter((s) => s.state === 'CRITICAL').length;
  const openIncidents = incidents.filter((i) => i.status === 'OPEN').length;
  const chartData = [...snapshots]
    .filter((item) =>
      item.captured_at &&
      Number.isFinite(Number(item.response_time_ms))
    )
    .sort((a, b) =>
      new Date(a.captured_at) - new Date(b.captured_at)
    )
    .map((item) => ({
      time: new Date(item.captured_at).toLocaleTimeString(),
      latency: Number(item.response_time_ms),
      serviceId: item.service_id,
      serverId: item.server_id,
    }));


  return (
    <AppLayout title="Operations Dashboard">
      {loading ? (
        <div className="text-sm text-slate-500">Loading telemetry...</div>
      ) : error ? (
        <div className="p-4 rounded bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 uppercase">Monitored Servers</div>
              <div className="text-2xl font-semibold text-slate-900 mt-1">{servers.length}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 uppercase">Services OK</div>
              <div className="text-2xl font-semibold text-emerald-600 mt-1">{okCount} / {services.length}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 uppercase">Critical Services</div>
              <div className="text-2xl font-semibold text-red-600 mt-1">{critCount}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500 uppercase">Open Incidents</div>
              <div className="text-2xl font-semibold text-amber-600 mt-1">{openIncidents}</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-slate-800 mb-4">Service Response Latency (ms)</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="time" fontSize={11} />
                  <YAxis fontSize={11} />
                  <Tooltip formatter={(value) => [`${value} ms`, "Response Time"]} />
                  <Line type="monotone" dataKey="latency" stroke="#0284c7" strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
