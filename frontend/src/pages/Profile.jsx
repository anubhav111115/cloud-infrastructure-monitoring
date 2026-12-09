import React from 'react';
import { Link } from 'react-router-dom';
import AppLayout from '../components/layout/AppLayout.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function Profile() {
  const { user } = useAuth();

  return (
    <AppLayout title="User Profile">
      <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-xl space-y-3 text-sm">
        <div><span className="text-slate-500">Email:</span> <span className="font-medium">{user?.email}</span></div>
        <div><span className="text-slate-500">Full Name:</span> <span className="font-medium">{user?.full_name || 'N/A'}</span></div>
        <div><span className="text-slate-500">Role:</span> <span className="font-medium text-primary">{user?.role}</span></div>
        <div><span className="text-slate-500">Email Verified:</span> {user?.email_verified ? 'Yes' : 'No'}</div>
        <div><span className="text-slate-500">Last Login IP:</span> {user?.last_login_ip || 'N/A'}</div>
        <div className="pt-3">
          <Link to="/change-password" className="px-4 py-2 bg-primary text-white rounded-md text-xs font-medium">
            Change Password
          </Link>
        </div>
      </div>
    </AppLayout>
  );
}
