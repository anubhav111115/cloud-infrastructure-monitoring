import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api.js';

export default function Setup() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [isInitialized, setIsInitialized] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get('/auth/setup-status').then((res) => {
      setIsInitialized(Boolean(res.data.isInitialized));
    }).catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/setup', { email, password, full_name: fullName });
      setSuccess('Super Admin initialized. Redirecting to sign in...');
      setTimeout(() => navigate('/login'), 1200);
    } catch (err) {
      setError(err.response?.data?.message || 'Setup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-content-bg p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-sm p-8">
        <div className="text-xs font-bold uppercase tracking-wider text-secondary">One-Time Initialization</div>
        <h1 className="text-2xl font-semibold text-slate-900 mt-1">Initial Super Admin Setup</h1>

        {isInitialized ? (
          <div className="mt-4 p-4 rounded bg-slate-50 border border-slate-200 text-sm text-slate-700">
            System is already initialized. Please <button onClick={() => navigate('/login')} className="text-primary underline">sign in</button>.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
            {success && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">{success}</div>}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                placeholder="System Administrator"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                placeholder="superadmin@cloudops.local"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
              <p className="text-xs text-slate-500 mt-1">Min 10 chars, upper, lower, number, and special character.</p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-secondary hover:bg-teal-700 text-white font-medium rounded-md text-sm disabled:opacity-50"
            >
              {loading ? 'Creating...' : 'Create Super Admin'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
