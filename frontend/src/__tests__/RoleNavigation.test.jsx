import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import AppLayout from '../components/layout/AppLayout.jsx';

const mockUseAuth = vi.fn();

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('Role-Based Navigation in AppLayout', () => {
  test('VIEWER sees monitoring links but not admin links', () => {
    mockUseAuth.mockReturnValue({
      user: { email: 'viewer@cloudops.local', role: 'VIEWER' },
      logout: vi.fn(),
      hasPermission: (p) => ['dashboard:read', 'infrastructure:read', 'incidents:read'].includes(p),
    });

    render(
      <MemoryRouter>
        <AppLayout title="Test">Content</AppLayout>
      </MemoryRouter>
    );

    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.getByText('Servers')).toBeInTheDocument();
    expect(screen.queryByText('Users')).not.toBeInTheDocument();
    expect(screen.queryByText('Audit Logs')).not.toBeInTheDocument();
  });

  test('SUPER_ADMIN sees full admin navigation links', () => {
    mockUseAuth.mockReturnValue({
      user: { email: 'super@cloudops.local', role: 'SUPER_ADMIN' },
      logout: vi.fn(),
      hasPermission: () => true,
    });

    render(
      <MemoryRouter>
        <AppLayout title="Test">Content</AppLayout>
      </MemoryRouter>
    );

    expect(screen.getByText('Users')).toBeInTheDocument();
    expect(screen.getByText('Roles & Perms')).toBeInTheDocument();
    expect(screen.getByText('Sessions')).toBeInTheDocument();
    expect(screen.getByText('Audit Logs')).toBeInTheDocument();
  });
});
