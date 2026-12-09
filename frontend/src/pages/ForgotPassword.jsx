import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api.js';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await api.post('/auth/forgot-password', { email });
      setMessage(res.data.message);
    } catch (err) {
      setError(err.response?.data?.message || 'Request failed');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-content-bg p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-sm p-8">
        <h1 className="text-xl font-semibold text-slate-900">Forgot Password</h1>
        <p className="text-sm text-slate-500 mt-1">Enter your account email to request a reset token.</p>
        {message && <div className="mt-4 p-3 rounded bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">{message}</div>}
        {error && <div className="mt-4 p-3 rounded bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
            placeholder="user@cloudops.local"
          />
          <button type="submit" className="w-full py-2 px-4 bg-primary text-white rounded-md text-sm font-medium">
            Send Reset Link
          </button>
        </form>
        <div className="mt-4 text-xs">
          <Link to="/login" className="text-primary hover:underline">Back to Sign In</Link>
        </div>
      </div>
    </div>
  );
}
