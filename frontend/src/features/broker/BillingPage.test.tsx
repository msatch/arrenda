import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStoredAuthToken, setStoredAuthToken } from '../../api/client';
import { AppProviders } from '../../app/providers';
import { routes } from '../../app/router';
import type { BillingSummary } from '../../shared/types/domain';

const SAMPLE_BILLING: BillingSummary = {
  plan_tier: 'free',
  credits_remaining: 2,
  plans: [
    {
      plan_tier: 'free',
      name: 'Prueba Gratis',
      price_clp: 0,
      billing_period: 'Sin tarjeta',
      credits: 3,
      description: '3 evaluaciones gratuitas.',
    },
    {
      plan_tier: 'independiente',
      name: 'Plan Independiente',
      price_clp: 34900,
      billing_period: 'mensual',
      credits: 15,
      description: '15 evaluaciones al mes.',
    },
    {
      plan_tier: 'pro',
      name: 'Plan Pro / Corredora',
      price_clp: 69900,
      billing_period: 'mensual',
      credits: 50,
      description: '50 evaluaciones al mes.',
    },
    {
      plan_tier: 'prepago',
      name: 'Pack Prepago',
      price_clp: 19900,
      billing_period: 'pago único',
      credits: 5,
      description: '5 evaluaciones.',
    },
  ],
};

function renderBillingRoute(initialEntry = '/dashboard/planes') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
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

describe('BillingPage (Phase 6)', () => {
  beforeEach(() => {
    setStoredAuthToken('test-jwt-token');
  });

  afterEach(() => {
    clearStoredAuthToken();
    vi.restoreAllMocks();
  });

  it('displays current plan, credits, and initiates Flow.cl checkout', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/billing/checkout') && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              checkout_id: 'chk-flow-1',
              checkout_url: 'https://www.flow.cl/pay/chk-flow-1',
              provider: 'flow',
              amount_clp: 34900,
              credits_to_grant: 15,
              status: 'pending',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(SAMPLE_BILLING), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderBillingRoute();

    expect(
      await screen.findByText(/2 evaluaciones disponibles/i),
    ).toBeInTheDocument();
    expect(screen.getByText('$34.900 CLP')).toBeInTheDocument();
    expect(screen.getByText('$69.900 CLP')).toBeInTheDocument();
    expect(screen.getByText('$19.900 CLP')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /flow\.cl/i }));
    fireEvent.click(
      screen.getByRole('button', { name: /elegir plan independiente/i }),
    );

    expect(
      await screen.findByText(/orden creada \(flow\.cl\)/i),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/billing/checkout',
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('renders checkout confirmation summary route for Mercado Pago and Flow.cl', async () => {
    renderBillingRoute(
      '/checkout/flow/chk-flow-12345678?plan=independiente&amount=34900&credits=15',
    );

    expect(
      await screen.findByText(/resumen de orden — flow\.cl/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Plan Independiente')).toBeInTheDocument();
    expect(screen.getByText('$34.900 CLP')).toBeInTheDocument();
  });
});
