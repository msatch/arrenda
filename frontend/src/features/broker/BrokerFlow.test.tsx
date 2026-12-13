import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStoredAuthToken, setStoredAuthToken } from '../../api/client';
import { AppProviders } from '../../app/providers';
import { routes } from '../../app/router';
import type {
  ApplicationDetail,
  ApplicationSummary,
  Broker,
  CandidateComparison,
  Property,
} from '../../shared/types/domain';

const SAMPLE_PROPERTY: Property = {
  id: 'prop-1',
  broker_id: 'broker-1',
  slug: 'providencia-2d2b-a4f2',
  source_url: null,
  title: 'Depto 2D2B Providencia',
  comuna: 'Providencia',
  rent_amount: 750000,
  rent_currency: 'CLP',
  common_expenses_clp: 110000,
  pets_allowed: false,
  available_from: '2026-12-20',
  rules: {
    income_multiplier: 3.0,
    include_gc: false,
    allow_co_applicant: true,
    aval_policy: 'if_needed',
    min_tenure_months: 6,
    required_docs: ['cedula', 'liquidacion', 'afp_12m', 'dicom_cmf'],
  },
  status: 'active',
  created_at: '2026-12-10T10:00:00Z',
};

function renderBrokerRoute(initialEntry: string) {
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

describe('Broker Modules 1 & 4 flows', () => {
  beforeEach(() => {
    setStoredAuthToken('test-jwt-token');
  });

  afterEach(() => {
    clearStoredAuthToken();
    vi.restoreAllMocks();
  });

  it('saves only supported broker profile fields', async () => {
    const broker: Broker = {
      id: 'broker-1',
      user_id: 'user-1',
      full_name: 'Ana Pérez',
      agency_name: null,
      whatsapp_phone: '+56912345678',
      logo_url: null,
      plan_tier: 'free',
      credits_remaining: 3,
      created_at: '2026-12-10T10:00:00Z',
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/workspaces')) {
        return Response.json({
          active_workspace_id: broker.id,
          workspaces: [{ broker, role: 'owner' }],
        });
      }
      if (init?.method === 'PATCH') {
        return Response.json({ ...broker, full_name: 'Ana Soto' });
      }
      return Response.json(broker);
    });

    renderBrokerRoute('/dashboard/perfil');
    fireEvent.change(await screen.findByDisplayValue(broker.full_name), {
      target: { value: ' Ana Soto ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /guardar cambios/i }));

    expect(await screen.findByText(/perfil actualizado correctamente/i)).toBeInTheDocument();
    const patch = fetchSpy.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(patch?.[0]).toBe('/api/v1/brokers/me');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
      full_name: 'Ana Soto',
      agency_name: null,
      whatsapp_phone: broker.whatsapp_phone,
      logo_url: null,
    });
  });

  it('creates a property with Chilean defaults and copies WhatsApp template', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/workspaces')) {
        return new Response(
          JSON.stringify({ active_workspace_id: 'broker-1', workspaces: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(SAMPLE_PROPERTY), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderBrokerRoute('/dashboard/properties/new');

    fireEvent.change(screen.getByLabelText(/título de la propiedad/i), {
      target: { value: 'Depto 2D2B Providencia' },
    });
    fireEvent.change(screen.getByLabelText(/^comuna/i), {
      target: { value: 'Providencia' },
    });
    fireEvent.change(screen.getByLabelText(/canon de arriendo/i), {
      target: { value: '750000' },
    });
    fireEvent.change(screen.getByLabelText(/gastos comunes \(clp\)/i), {
      target: { value: '110000' },
    });

    fireEvent.click(screen.getByRole('button', { name: /crear enlace de arriendo/i }));

    expect(
      await screen.findByText(/propiedad creada con éxito/i),
    ).toBeInTheDocument();

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/properties',
      expect.objectContaining({ method: 'POST' }),
    );

    fireEvent.click(
      screen.getByRole('button', { name: /copiar mensaje para whatsapp/i }),
    );

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining('/p/providencia-2d2b-a4f2'),
      );
    });
  });

  it('renders pipeline triage and opens missing-docs WhatsApp reminder dialog', async () => {
    const apps: ApplicationSummary[] = [
      {
        id: 'app-1',
        property_id: 'prop-1',
        status: 'incomplete_docs',
        prequal_passed: true,
        primary_name: 'Camila Soto',
        primary_rut: '18.234.567-8',
        employment_type: 'dependent',
        declared_income_clp: 2400000,
        verified_income_clp: null,
        income_ratio: null,
        docs_completed: 2,
        docs_required: 4,
        pass_count: 1,
        amber_count: 0,
        red_count: 0,
        landlord_decision: null,
        desired_move_in_date: '2027-01-01',
        has_pets: false,
        created_at: '2026-12-10T12:00:00Z',
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/properties/prop-1')) {
        return Promise.resolve(
          new Response(JSON.stringify(SAMPLE_PROPERTY), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/applications/app-1/missing-docs-message')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              whatsapp_phone: '+56912345678',
              missing_docs: ['Certificado de 12 cotizaciones AFP'],
              message_text:
                'Hola Camila, solo nos falta: Certificado de 12 cotizaciones AFP.',
              whatsapp_url: 'https://wa.me/56912345678',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ items: apps }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderBrokerRoute('/dashboard/properties/prop-1');

    expect(await screen.findByText('Camila Soto')).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: /recordar por whatsapp/i }),
    );

    expect(
      await screen.findByText(/• Certificado de 12 cotizaciones AFP/i),
    ).toBeInTheDocument();
  });

  it('allows broker to mark an amber check as Revisado / Aclarado with override note', async () => {
    const detail: ApplicationDetail = {
      application: {
        id: 'app-2',
        property_id: 'prop-1',
        broker_id: 'broker-1',
        status: 'ready_for_review',
        prequal_passed: true,
        prequal_answers: {},
        resume_token: 'res-2',
        consent_accepted_at: '2026-12-10T12:00:00Z',
        broker_notes: null,
        created_at: '2026-12-10T12:00:00Z',
      },
      property: SAMPLE_PROPERTY,
      participants: [
        {
          id: 'part-1',
          application_id: 'app-2',
          broker_id: 'broker-1',
          role: 'primary',
          employment_type: 'dependent',
          full_name: 'Diego Rojas',
          rut: '16.543.210-K',
          email: 'diego@example.cl',
          whatsapp_phone: '+56987654321',
          declared_income_clp: 2600000,
          delegate_token: null,
          created_at: '2026-12-10T12:00:00Z',
        },
      ],
      documents: [],
      extractions: [],
      verification_checks: [
        {
          id: 'chk-1',
          application_id: 'app-2',
          broker_id: 'broker-1',
          check_code: 'LIQUIDACION_AFP_TAXABLE',
          severity: 'amber',
          title: 'Diferencia menor en renta imponible',
          detail: 'Liquidación de octubre incluye bono variable.',
          broker_override_note: null,
          broker_dismissed: false,
          computed_at: '2026-12-10T13:00:00Z',
        },
      ],
      latest_share: null,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/checks/chk-1') && init?.method === 'PATCH') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ...detail.verification_checks[0],
              broker_dismissed: true,
              broker_override_note: 'Bono anual confirmado por RRHH',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify(detail), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    renderBrokerRoute('/dashboard/applications/app-2');

    expect(
      await screen.findByText(/diferencia menor en renta imponible/i),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /marcar como revisado \/ aclarado/i }),
    );

    fireEvent.change(screen.getByLabelText(/nota de aclaración/i), {
      target: { value: 'Bono anual confirmado por RRHH' },
    });

    fireEvent.click(screen.getByRole('button', { name: /confirmar aclaración/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/v1/applications/app-2/checks/chk-1',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });
  });

  it('renders side-by-side candidate comparison table', async () => {
    const candidates: CandidateComparison[] = [
      {
        application_id: 'app-1',
        primary_name: 'Camila Soto',
        status: 'ready_for_review',
        employment_type: 'dependent',
        verified_income_clp: 2850000,
        income_ratio: 3.8,
        afp_months_paid: 12,
        commercial_status: 'Sin morosidades',
        has_co_applicant: false,
        has_aval: false,
        desired_move_in_date: '2027-01-01',
        has_pets: false,
        active_amber_count: 0,
        active_red_count: 0,
        dismissed_count: 0,
      },
      {
        application_id: 'app-2',
        primary_name: 'Diego Rojas',
        status: 'ready_for_review',
        employment_type: 'dependent',
        verified_income_clp: 2325000,
        income_ratio: 3.1,
        afp_months_paid: 5,
        commercial_status: '1 alerta',
        has_co_applicant: true,
        has_aval: true,
        desired_move_in_date: '2027-01-15',
        has_pets: true,
        active_amber_count: 1,
        active_red_count: 0,
        dismissed_count: 1,
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/workspaces')) {
        return new Response(
          JSON.stringify({ active_workspace_id: 'broker-1', workspaces: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ property: SAMPLE_PROPERTY, candidates }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderBrokerRoute('/dashboard/properties/prop-1/comparar?ids=app-1,app-2');

    expect(
      await screen.findByText(/comparación lado a lado \(2 postulantes\)/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Camila Soto')).toBeInTheDocument();
    expect(screen.getByText('Diego Rojas')).toBeInTheDocument();
    expect(screen.getByText('3.8x')).toBeInTheDocument();
    expect(screen.getByText('12/12 AFP')).toBeInTheDocument();
    expect(screen.getByText('Complemento + Aval')).toBeInTheDocument();
  });
});
