import React, { useEffect, useState } from 'react';
import AppLayout from '../components/layout/AppLayout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../services/api.js';

export default function UserManagement() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('VIEWER');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadUsers = () => {
    api.get('/users')
      .then((res) => setUsers(res.data.users || []))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load users'));
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.post('/users', { email, password, role });
      setMessage('User created');
      setEmail('');
      setPassword('');
      loadUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create user');
    }
  };

  const toggleStatus = async (u) => {
    await api.patch(`/users/${u.id}/status`, { is_active: !u.is_active });
    loadUsers();
  };

  return (
    <AppLayout title="User Management">
      <div className="space-y-6">
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Password</label>
            <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
            <select value={role} onChange={(e) => setRole(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded text-sm">
              <option value="VIEWER">VIEWER</option>
              {currentUser?.role === 'SUPER_ADMIN' && <option value="ADMIN">ADMIN</option>}
            </select>
          </div>
          <button type="submit" className="px-4 py-2 bg-primary text-white rounded text-sm font-medium">Create User</button>
        </form>

        {message && <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-sm text-emerald-700">{message}</div>}
        {error && <div className="p-3 rounded bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium">{u.email}</td>
                  <td className="px-4 py-3">{u.role}</td>
                  <td className="px-4 py-3">{u.is_active ? 'Active' : 'Inactive'}</td>
                  <td className="px-4 py-3">
                    {u.id !== currentUser?.id && (
                      <button onClick={() => toggleStatus(u)} className="text-xs px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50">
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppLayout>
  );
}
