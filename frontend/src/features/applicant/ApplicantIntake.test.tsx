import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PropertyIntakePage } from './PropertyIntakePage';
import { ResumeApplicationPage } from './ResumeApplicationPage';
import { DelegateUploadPage } from './DelegateUploadPage';
import * as api from './api';

vi.mock('./api', () => ({
  getPublicProperty: vi.fn(),
  createPublicApplication: vi.fn(),
  getResumeApplication: vi.fn(),
  acceptApplicationConsent: vi.fn(),
  addDelegateParticipant: vi.fn(),
  getDelegatePortal: vi.fn(),
  presignPublicDocumentUpload: vi.fn(),
  uploadFileToPresignedUrl: vi.fn(),
  completePublicDocumentUpload: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const mockPropertyResponse: api.PublicPropertyResponse = {
  broker: {
    full_name: 'Camila Rojas',
    agency_name: 'Rojas Propiedades',
    whatsapp_phone: '+56912345678',
    logo_url: null,
  },
  property: {
    id: 'prop-1',
    broker_id: 'broker-1',
    slug: 'depto-providencia-2d',
    source_url: null,
    title: 'Depto 2D2B Metro Manuel Montt',
    comuna: 'Providencia',
    rent_amount: 650000,
    rent_currency: 'CLP',
    common_expenses_clp: 95000,
    pets_allowed: false,
    available_from: '2026-12-15',
    rules: {
      income_multiplier: 3,
      include_gc: true,
      allow_co_applicant: true,
      aval_policy: 'if_needed',
      min_tenure_months: 6,
      required_docs: ['cedula', 'liquidacion', 'afp_12m', 'dicom_cmf'],
    },
    status: 'active',
    created_at: '2026-12-01T10:00:00Z',
  },
};

describe('Applicant Intake Flows (Module 2)', () => {
  it('requires Ley 21.719 consent and shows polite confirmation when soft-filtered', async () => {
    vi.mocked(api.getPublicProperty).mockResolvedValue(mockPropertyResponse);
    vi.mocked(api.createPublicApplication).mockResolvedValue({
      application: {
        id: 'app-1',
        property_id: 'prop-1',
        broker_id: 'broker-1',
        status: 'prequalifying',
        prequal_passed: false,
        prequal_answers: {},
        resume_token: 'res-123',
        consent_accepted_at: '2026-12-10T10:00:00Z',
        broker_notes: null,
        created_at: '2026-12-10T10:00:00Z',
      },
      participant: {
        id: 'part-1',
        application_id: 'app-1',
        broker_id: 'broker-1',
        role: 'primary',
        employment_type: 'dependent',
        full_name: 'Matías Soto',
        rut: null,
        email: 'matias@example.com',
        whatsapp_phone: '+56987654321',
        declared_income_clp: 1200000,
        delegate_token: null,
        created_at: '2026-12-10T10:00:00Z',
      },
      resume_token: 'res-123',
      prequal_passed: false,
    });

    render(
      <MemoryRouter initialEntries={['/p/depto-providencia-2d']}>
        <Routes>
          <Route path="/p/:slug" element={<PropertyIntakePage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText('Depto 2D2B Metro Manuel Montt');

    fireEvent.change(screen.getByLabelText(/Nombre completo/i), {
      target: { value: 'Matías Soto' },
    });
    fireEvent.change(screen.getByLabelText(/WhatsApp/i), {
      target: { value: '+56987654321' },
    });
    fireEvent.change(screen.getByLabelText(/Correo electrónico/i), {
      target: { value: 'matias@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Renta líquida mensual aproximada/i), {
      target: { value: '1200000' },
    });

    // Submitting without consent shows validation alert
    fireEvent.click(screen.getByRole('button', { name: /Continuar a carga de documentos/i }));
    expect(
      await screen.findByText(/Debes aceptar la autorización de privacidad/i),
    ).toBeTruthy();

    // Accept consent and submit -> soft-filtered confirmation
    fireEvent.click(screen.getByRole('checkbox', { name: /Autorizo el tratamiento/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuar a carga de documentos/i }));

    expect(
      await screen.findByText(
        /Recibimos tus datos; el corredor revisará tu postulación y te contactará por WhatsApp/i,
      ),
    ).toBeTruthy();
  });

  it('renders dynamic dependent checklist and generates private delegate link', async () => {
    vi.mocked(api.getResumeApplication).mockResolvedValue({
      application: {
        id: 'app-1',
        property_id: 'prop-1',
        broker_id: 'broker-1',
        status: 'incomplete_docs',
        prequal_passed: true,
        prequal_answers: {},
        resume_token: 'res-123',
        consent_accepted_at: '2026-12-10T10:00:00Z',
        broker_notes: null,
        created_at: '2026-12-10T10:00:00Z',
      },
      property: mockPropertyResponse.property,
      broker: mockPropertyResponse.broker,
      primary_participant: {
        id: 'part-1',
        application_id: 'app-1',
        broker_id: 'broker-1',
        role: 'primary',
        employment_type: 'dependent',
        full_name: 'Francisca Muñoz',
        rut: null,
        email: 'fran@example.com',
        whatsapp_phone: '+56911112222',
        declared_income_clp: 2400000,
        delegate_token: null,
        created_at: '2026-12-10T10:00:00Z',
      },
      participants: [
        {
          id: 'part-1',
          application_id: 'app-1',
          broker_id: 'broker-1',
          role: 'primary',
          employment_type: 'dependent',
          full_name: 'Francisca Muñoz',
          rut: null,
          email: 'fran@example.com',
          whatsapp_phone: '+56911112222',
          declared_income_clp: 2400000,
          delegate_token: null,
          created_at: '2026-12-10T10:00:00Z',
        },
      ],
      documents: [],
    });

    vi.mocked(api.addDelegateParticipant).mockResolvedValue({
      participant: {
        id: 'part-2',
        application_id: 'app-1',
        broker_id: 'broker-1',
        role: 'aval',
        employment_type: 'dependent',
        full_name: 'Jorge Muñoz',
        rut: null,
        email: null,
        whatsapp_phone: null,
        declared_income_clp: null,
        delegate_token: 'del-999',
        created_at: '2026-12-10T10:05:00Z',
      },
      delegate_token: 'del-999',
      delegate_url: 'https://arrenda.cl/delegate/del-999',
    });

    render(
      <MemoryRouter initialEntries={['/apply/res-123']}>
        <Routes>
          <Route path="/apply/:resumeToken" element={<ResumeApplicationPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('0 de 4 documentos listos')).toBeTruthy();
    expect(screen.getByText('Liquidaciones de sueldo (últimos 3 meses)')).toBeTruthy();
    expect(screen.getByText('Certificado de cotizaciones AFP (12 meses)')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Nombre completo del Aval o Co-postulante/i), {
      target: { value: 'Jorge Muñoz' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Generar enlace privado para Aval \/ Co-postulante/i }),
    );

    await waitFor(() => {
      expect(screen.getByText(/https:\/\/arrenda\.cl\/delegate\/del-999/i)).toBeTruthy();
    });
  });

  it('shows privacy notice on delegate upload portal', async () => {
    vi.mocked(api.getDelegatePortal).mockResolvedValue({
      participant: {
        id: 'part-2',
        application_id: 'app-1',
        broker_id: 'broker-1',
        role: 'aval',
        employment_type: 'independent',
        full_name: 'Jorge Muñoz',
        rut: null,
        email: null,
        whatsapp_phone: null,
        declared_income_clp: null,
        delegate_token: 'del-999',
        created_at: '2026-12-10T10:05:00Z',
      },
      property: {
        title: 'Depto 2D2B Metro Manuel Montt',
        comuna: 'Providencia',
        rules: mockPropertyResponse.property.rules,
      },
      broker: mockPropertyResponse.broker,
      documents: [],
      required_docs: ['cedula', 'carpeta_sii', 'dicom_cmf'],
    });

    render(
      <MemoryRouter initialEntries={['/delegate/del-999']}>
        <Routes>
          <Route path="/delegate/:delegateToken" element={<DelegateUploadPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Tu enlace es privado/i)).toBeTruthy();
    expect(screen.getByText('Carpeta Tributaria SII')).toBeTruthy();
  });
});
