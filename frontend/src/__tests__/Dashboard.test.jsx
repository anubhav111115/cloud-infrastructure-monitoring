import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import Dashboard from '../pages/Dashboard.jsx';
import api from '../services/api.js';

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: { email: 'super@cloudops.local', role: 'SUPER_ADMIN' },
    logout: vi.fn(),
    hasPermission: () => true,
  }),
}));

describe('Dashboard Page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test('renders server, service, critical, and incident metrics', async () => {
    vi.spyOn(api, 'get').mockImplementation((url) => {
      if (url === '/servers') return Promise.resolve({ data: { servers: [{ id: 1 }, { id: 2 }] } });
      if (url === '/services') {
        return Promise.resolve({
          data: {
            services: [
              ...Array.from({ length: 10 }, (_, i) => ({ id: i + 1, state: 'OK' })),
              { id: 11, state: 'CRITICAL' },
            ],
          },
        });
      }
      if (url === '/incidents') return Promise.resolve({ data: { incidents: [{ id: 1, status: 'OPEN' }] } });
      if (url === '/metrics/snapshots') {
        return Promise.resolve({
          data: { snapshots: [{ captured_at: new Date().toISOString(), response_time_ms: 42 }] },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('10 / 11')).toBeInTheDocument());
    expect(screen.getByText('Monitored Servers')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  test('renders error banner when API request fails', async () => {
    vi.spyOn(api, 'get').mockRejectedValue({ response: { data: { message: 'Telemetry API unavailable' } } });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Telemetry API unavailable')).toBeInTheDocument());
  });
});
