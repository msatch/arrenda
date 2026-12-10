import { render, screen } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    vi.restoreAllMocks();
  });

  it('renders broker dashboard and displays API health status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'ok',
          service: 'arrenda-api',
          version: '0.1.0',
          stage: 'dev',
          database_configured: false,
          timestamp: '2026-01-01T00:00:00Z',
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    renderRoute('/dashboard');

    expect(
      screen.getByRole('heading', { name: /panel de propiedades en arriendo/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText('API: ok')).toBeInTheDocument();
  });

  it('renders applicant intake route for a property slug', () => {
    renderRoute('/p/providencia-2d2b');

    expect(
      screen.getByRole('heading', { name: /postulación de arriendo/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Enlace: /p/providencia-2d2b')).toBeInTheDocument();
  });

  it('renders landlord Ficha del Postulante route', () => {
    renderRoute('/ficha/demo-token');

    expect(
      screen.getByRole('heading', { name: /ficha del postulante/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('Ficha: demo-token')).toBeInTheDocument();
  });
});
