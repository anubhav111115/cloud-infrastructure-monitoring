import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import { AuthProvider, useAuth } from '../context/AuthContext.jsx';
import api from '../services/api.js';

function Consumer() {
  const { user, loading, login, logout, hasPermission } = useAuth();
  if (loading) return <div>Loading...</div>;
  return (
    <div>
      <div data-testid="email">{user ? user.email : 'anonymous'}</div>
      <div data-testid="can-manage">{hasPermission('users:manage_super') ? 'yes' : 'no'}</div>
      <button onClick={() => login('super@cloudops.local', 'Pass123!@#')}>DoLogin</button>
      <button onClick={() => logout()}>DoLogout</button>
    </div>
  );
}

describe('AuthContext', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test('initializes anonymous when refresh fails, then logs in and logs out', async () => {
    vi.spyOn(api, 'post').mockImplementation((url) => {
      if (url === '/auth/refresh') return Promise.reject(new Error('No cookie'));
      if (url === '/auth/login') return Promise.resolve({ data: { accessToken: 'abc' } });
      if (url === '/auth/logout') return Promise.resolve({ data: { message: 'Logged out' } });
      return Promise.reject(new Error('Unexpected'));
    });

    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        user: { id: 1, email: 'super@cloudops.local', role: 'SUPER_ADMIN' },
        permissions: ['users:manage_super', 'dashboard:read'],
      },
    });

    render(
      <AuthProvider>
        <Consumer />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId('email')).toHaveTextContent('anonymous'));
    expect(screen.getByTestId('can-manage')).toHaveTextContent('no');

    fireEvent.click(screen.getByText('DoLogin'));
    await waitFor(() => expect(screen.getByTestId('email')).toHaveTextContent('super@cloudops.local'));
    expect(screen.getByTestId('can-manage')).toHaveTextContent('yes');

    fireEvent.click(screen.getByText('DoLogout'));
    await waitFor(() => expect(screen.getByTestId('email')).toHaveTextContent('anonymous'));
  });
});
