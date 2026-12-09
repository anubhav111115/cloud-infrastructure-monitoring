import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import api from '../../services/api.js';
import MonitoringSourceIndicator from '../MonitoringSourceIndicator.jsx';
import {
  LayoutDashboard,
  Server,
  Activity,
  AlertTriangle,
  Users,
  Shield,
  KeyRound,
  FileText,
  User,
  LogOut,
} from 'lucide-react';

export default function AppLayout({ title, children }) {
  const { user, logout, hasPermission } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [monitoringSource, setMonitoringSource] = useState('unknown');

  useEffect(() => {
    api.get('/servers')
      .then(({ data }) => setMonitoringSource(
        data.source || data.servers?.[0]?.monitoring_source || 'unknown'
      ))
      .catch(() => setMonitoringSource('unknown'));
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true },
    { to: '/servers', label: 'Servers', icon: Server, show: hasPermission('infrastructure:read') },
    { to: '/services', label: 'Services', icon: Activity, show: hasPermission('infrastructure:read') },
    { to: '/incidents', label: 'Incidents', icon: AlertTriangle, show: hasPermission('incidents:read') },
    { to: '/admin/users', label: 'Users', icon: Users, show: hasPermission('users:manage_viewer') },
    { to: '/admin/roles', label: 'Roles & Perms', icon: Shield, show: hasPermission('users:manage_admin') },
    { to: '/admin/sessions', label: 'Sessions', icon: KeyRound, show: hasPermission('sessions:revoke') },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: FileText, show: hasPermission('audit:read') },
    { to: '/profile', label: 'Profile', icon: User, show: true },
  ];

  return (
    <div className="min-h-screen flex bg-content-bg">
      <aside className="w-64 bg-sidebar-bg text-slate-200 flex flex-col shrink-0">
        <div className="p-5 border-b border-slate-800">
          <div className="text-sm font-bold tracking-wider uppercase text-sky-400">CloudOps</div>
          <div className="text-xs text-slate-400 mt-0.5">Control Center</div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
                    active ? 'bg-primary text-white font-medium' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </Link>
              );
            })}
        </nav>
        <div className="p-4 border-t border-slate-800 text-xs text-slate-400">
          <div className="truncate font-medium text-slate-200">{user?.email}</div>
          <div className="mt-0.5 text-sky-400">{user?.role}</div>
          <button
            onClick={handleLogout}
            className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>
      <main className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
          <MonitoringSourceIndicator source={monitoringSource} />
        </header>
        <div className="p-6 flex-1">{children}</div>
      </main>
    </div>
  );
}
