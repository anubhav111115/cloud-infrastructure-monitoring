import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import Servers from '../pages/Servers.jsx';
import Services from '../pages/Services.jsx';
import api from '../services/api.js';

const mockUseAuth = vi.fn();

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('Monitoring Pages (Servers & Services)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test('Servers page renders mocked puppet and appserver nodes', async () => {
    mockUseAuth.mockReturnValue({
      user: { email: 'viewer@cloudops.local', role: 'VIEWER' },
      logout: vi.fn(),
      hasPermission: () => true,
    });
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        servers: [
          { id: 1, hostname: 'puppet', role: 'management', private_ip: '172.31.12.154', os: 'Ubuntu 24.04', cpu: '2 vCPU', ram: '4 GB', puppet_managed: true },
          { id: 2, hostname: 'appserver', role: 'application', private_ip: '172.31.39.58', os: 'Ubuntu 24.04', cpu: '2 vCPU', ram: '4 GB', puppet_managed: true },
        ],
      },
    });

    render(
      <MemoryRouter>
        <Servers />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('puppet')).toBeInTheDocument());
    expect(screen.getByText('appserver')).toBeInTheDocument();
  });

  test('Services page renders Swap CRITICAL and hides Force Check for VIEWER', async () => {
    mockUseAuth.mockReturnValue({
      user: { email: 'viewer@cloudops.local', role: 'VIEWER' },
      logout: vi.fn(),
      hasPermission: (p) => p === 'infrastructure:read',
    });
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        services: [
          { id: 1, name: 'HTTP', state: 'OK', response_time_ms: 45, output: 'Service HTTP OK' },
          { id: 7, name: 'Swap', state: 'CRITICAL', response_time_ms: 0, output: 'SWAP USAGE CRITICAL' },
        ],
      },
    });

    render(
      <MemoryRouter>
        <Services />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Swap')).toBeInTheDocument());
    expect(screen.getByText('CRITICAL')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /force check/i })).not.toBeInTheDocument();
  });
});
