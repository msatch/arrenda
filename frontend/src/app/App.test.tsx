import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearStoredAuthToken,
  getStoredAuthToken,
  isJwtExpired,
  setStoredAuthToken,
} from '../api/client';
import { AppProviders } from './providers';
import { routes } from './router';

function renderRoute(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  const router = createMemoryRouter(routes, {
    initialEntries: [initialEntry],
  });

  return render(
    <AppProviders queryClient={queryClient}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

describe('App routing shells', () => {
  afterEach(() => {
    clearStoredAuthToken();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated broker visits to /login', () => {
    clearStoredAuthToken();
    renderRoute('/dashboard');

    expect(
      screen.getByRole('heading', { name: /iniciar sesión/i }),
    ).toBeInTheDocument();
  });

  it('renders broker dashboard and displays API health status when authenticated', async () => {
    setStoredAuthToken('test-jwt-token');
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/health')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: 'ok',
              service: 'arrenda-api',
              version: '0.1.0',
              stage: 'dev',
              database_configured: false,
              timestamp: '2026-01-01T00:00:00Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderRoute('/dashboard');

    expect(
      screen.getByRole('heading', { name: /panel de propiedades en arriendo/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText('API: ok')).toBeInTheDocument();
  });

  it('renders login and register routes cleanly', () => {
    renderRoute('/register');
    expect(
      screen.getByRole('heading', { name: /crear cuenta de corredor/i }),
    ).toBeInTheDocument();
  });

  it('opens responsive mobile navigation drawer in BrokerLayout', () => {
    setStoredAuthToken('test-jwt-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderRoute('/dashboard');
    fireEvent.click(screen.getByRole('button', { name: /abrir menú de navegación/i }));
    expect(screen.getByText('Navegación')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cerrar sesión/i })).toBeInTheDocument();
  });

  it('renders Google Sign-In button with return_to and displays Chilean Spanish OAuth alerts', () => {
    renderRoute('/login?oauth_error=account_exists_password');
    const googleLink = screen.getByRole('link', { name: /continuar con google/i });
    expect(googleLink).toHaveAttribute(
      'href',
      '/api/v1/auth/google/start?return_to=%2Fdashboard',
    );
    expect(
      screen.getByText(/ya existe una cuenta registrada con ese correo y contraseña/i),
    ).toBeInTheDocument();
  });

  it('exchanges single-use Google callback ticket and establishes authenticated broker session', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/google/exchange')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              access_token: 'header.eyJleHAiOjQxMDI0NDQ4MDB9.sig',
              broker: {
                id: 'broker-google-1',
                user_id: 'valentina@gmail.com',
                full_name: 'Valentina Rojas',
                agency_name: null,
                whatsapp_phone: '',
                logo_url: null,
                plan_tier: 'free',
                credits_remaining: 3,
                created_at: '2026-12-12T18:00:00Z',
              },
              return_to: '/dashboard',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url.includes('/api/v1/health')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              status: 'ok',
              service: 'arrenda-api',
              version: '0.1.0',
              stage: 'prod',
              database_configured: true,
              timestamp: '2026-12-12T18:00:00Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderRoute('/auth/google/callback?ticket=one-time-ticket-123');

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /panel de propiedades en arriendo/i }),
      ).toBeInTheDocument();
    });
    expect(getStoredAuthToken()).toBe('header.eyJleHAiOjQxMDI0NDQ4MDB9.sig');
  });

  it('detects expired 3-segment JWTs and purges them from localStorage', () => {
    // {"exp":1000000000} (year 2001)
    const expiredJwt = 'eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjEwMDAwMDAwMDB9.sig';
    expect(isJwtExpired(expiredJwt)).toBe(true);
    setStoredAuthToken(expiredJwt);
    expect(getStoredAuthToken()).toBeNull();
  });
});
