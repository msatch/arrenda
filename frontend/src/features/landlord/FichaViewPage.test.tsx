import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { FichaViewPage } from './FichaViewPage';
import * as api from './api';

vi.mock('./api', () => ({
  getPublicFicha: vi.fn(),
  unlockPublicFicha: vi.fn(),
  submitLandlordDecision: vi.fn(),
  getFichaBundle: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const mockFicha: api.FichaPayload = {
  share_id: 'share-1',
  application_id: 'app-1',
  include_raw_docs: true,
  landlord_decision: 'pending',
  landlord_comment: null,
  decided_at: null,
  broker: {
    full_name: 'Camila Rojas',
    agency_name: 'Rojas Propiedades',
    whatsapp_phone: '+56912345678',
    logo_url: null,
    plan_tier: 'free',
  },
  property: {
    title: 'Depto 2D2B Metro Manuel Montt',
    comuna: 'Providencia',
    rent_amount: 650000,
    rent_currency: 'CLP',
    common_expenses_clp: 95000,
  },
  applicant: {
    full_name: 'Francisca Muñoz',
    employment_type: 'dependent',
    verified_monthly_income_clp: 2850000,
    rent_to_income_ratio: 3.8,
    meets_requirements: true,
    employer_name: 'Tech Chile SpA',
    tenure_months: 24,
    afp_paid_months_12m: 12,
  },
  income_trend: [
    { period_ym: '2026-10', net_salary_clp: 2850000, base_salary_clp: 2500000, variable_bonus_clp: 350000 },
  ],
  co_participants: [],
  commercial_summary: {
    status_label: 'Sin morosidades',
    provider: 'cmf',
    report_date: '2026-12-09',
    total_overdue_clp: 0,
    active_adverse_records: 0,
  },
  verification_checks: [
    {
      id: 'chk-1',
      application_id: 'app-1',
      broker_id: 'broker-1',
      check_code: 'AFP_EMPLOYER_MATCH',
      severity: 'pass',
      title: 'Empleador coincide entre liquidaciones y AFP',
      detail: 'RUT empleador validado en los últimos 12 meses.',
      broker_override_note: null,
      broker_dismissed: false,
      computed_at: '2026-12-10T10:00:00Z',
    },
  ],
  broker_notes: 'Excelente postulante con estabilidad laboral comprobada.',
};

describe('FichaViewPage (Module 5)', () => {
  it('shows expired message on 410 Gone', async () => {
    vi.mocked(api.getPublicFicha).mockRejectedValue(new ApiError('Expired', 410, null));

    render(
      <MemoryRouter initialEntries={['/ficha/expired-token']}>
        <Routes>
          <Route path="/ficha/:shareToken" element={<FichaViewPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Este enlace ha expirado\. Solicita uno nuevo a tu corredor/i),
    ).toBeTruthy();
  });

  it('unlocks PIN-protected Ficha and submits 1-click landlord approval', async () => {
    vi.mocked(api.getPublicFicha).mockResolvedValue({ pin_required: true });
    vi.mocked(api.unlockPublicFicha).mockResolvedValue({
      ficha: mockFicha,
      view_token: 'vt-123',
    });
    vi.mocked(api.submitLandlordDecision).mockResolvedValue({
      landlord_decision: 'approved',
      landlord_comment: 'Aprobada para firma esta semana',
      decided_at: '2026-12-10T12:00:00Z',
    });

    render(
      <MemoryRouter initialEntries={['/ficha/pin-token']}>
        <Routes>
          <Route path="/ficha/:shareToken" element={<FichaViewPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Ficha protegida con PIN')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/PIN de acceso/i), { target: { value: '4829' } });
    fireEvent.click(screen.getByRole('button', { name: /Desbloquear Ficha/i }));

    expect(await screen.findByText('Francisca Muñoz')).toBeTruthy();
    expect(screen.getByText('Cumple requisitos')).toBeTruthy();
    expect(screen.getByText('12/12 cotizaciones AFP pagadas')).toBeTruthy();
    expect(screen.getByText('Evaluación verificada con Arrendatario Express')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Comentario opcional para el corredor/i), {
      target: { value: 'Aprobada para firma esta semana' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Aprobar Postulante/i }));

    await waitFor(() => {
      expect(api.submitLandlordDecision).toHaveBeenCalledWith(
        'pin-token',
        {
          landlord_decision: 'approved',
          landlord_comment: 'Aprobada para firma esta semana',
        },
        'vt-123',
      );
    });

    expect(await screen.findByText('Postulante aprobado')).toBeTruthy();
  });
});
