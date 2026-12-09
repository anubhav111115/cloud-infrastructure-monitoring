import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Login from './pages/Login.jsx';
import Setup from './pages/Setup.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import Servers from './pages/Servers.jsx';
import Services from './pages/Services.jsx';
import Incidents from './pages/Incidents.jsx';
import Profile from './pages/Profile.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import UserManagement from './pages/UserManagement.jsx';
import RolesPermissions from './pages/RolesPermissions.jsx';
import Sessions from './pages/Sessions.jsx';
import AuditLogs from './pages/AuditLogs.jsx';
import ProtectedRoute from './components/auth/ProtectedRoute.jsx';

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/setup" element={<Setup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/servers" element={<ProtectedRoute><Servers /></ProtectedRoute>} />
          <Route path="/services" element={<ProtectedRoute><Services /></ProtectedRoute>} />
          <Route path="/incidents" element={<ProtectedRoute><Incidents /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/change-password" element={<ProtectedRoute><ChangePassword /></ProtectedRoute>} />
          <Route
            path="/admin/users"
            element={<ProtectedRoute requiredPermission="users:manage_viewer"><UserManagement /></ProtectedRoute>}
          />
          <Route
            path="/admin/roles"
            element={<ProtectedRoute requiredPermission="users:manage_admin"><RolesPermissions /></ProtectedRoute>}
          />
          <Route
            path="/admin/sessions"
            element={<ProtectedRoute requiredPermission="sessions:revoke"><Sessions /></ProtectedRoute>}
          />
          <Route
            path="/admin/audit-logs"
            element={<ProtectedRoute requiredPermission="audit:read"><AuditLogs /></ProtectedRoute>}
          />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
