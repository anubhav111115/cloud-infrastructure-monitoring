import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api.js';

export default function ResetPassword() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await api.post('/auth/reset-password', { token, password });
      setMessage(res.data.message);
    } catch (err) {
      setError(err.response?.data?.message || 'Reset failed');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-content-bg p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-sm p-8">
        <h1 className="text-xl font-semibold text-slate-900">Reset Password</h1>
        {message && <div className="mt-4 p-3 rounded bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">{message}</div>}
        {error && <div className="mt-4 p-3 rounded bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <input
            type="text"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            placeholder="Reset token"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            placeholder="New strong password"
          />
          <button type="submit" className="w-full py-2 px-4 bg-primary text-white rounded-md text-sm font-medium">
            Reset Password
          </button>
        </form>
        <div className="mt-4 text-xs">
          <Link to="/login" className="text-primary hover:underline">Back to Sign In</Link>
        </div>
      </div>
    </div>
  );
}
