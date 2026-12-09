import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { vi } from 'vitest';
import ProtectedRoute from '../components/auth/ProtectedRoute.jsx';

const mockUseAuth = vi.fn();

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('ProtectedRoute & Role-Based Route Access', () => {
  test('redirects unauthenticated user to /login', () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false, hasPermission: () => false });
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route path="/" element={<ProtectedRoute><div>Secret</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Login Page')).toBeInTheDocument();
  });

  test('renders 403 Access Denied when missing requiredPermission', () => {
    mockUseAuth.mockReturnValue({
      user: { email: 'viewer@cloudops.local', role: 'VIEWER' },
      loading: false,
      hasPermission: () => false,
    });
    render(
      <MemoryRouter>
        <ProtectedRoute requiredPermission="users:manage_admin">
          <div>Admin Panel</div>
        </ProtectedRoute>
      </MemoryRouter>
    );
    expect(screen.getByText(/Access Denied \(403\)/i)).toBeInTheDocument();
  });

  test('renders protected children when user has requiredPermission', () => {
    mockUseAuth.mockReturnValue({
      user: { email: 'super@cloudops.local', role: 'SUPER_ADMIN' },
      loading: false,
      hasPermission: (p) => p === 'users:manage_admin',
    });
    render(
      <MemoryRouter>
        <ProtectedRoute requiredPermission="users:manage_admin">
          <div>Admin Panel</div>
        </ProtectedRoute>
      </MemoryRouter>
    );
    expect(screen.getByText('Admin Panel')).toBeInTheDocument();
  });
});
