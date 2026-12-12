import { render, screen } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearStoredAuthToken, setStoredAuthToken } from '../api/client';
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
});
