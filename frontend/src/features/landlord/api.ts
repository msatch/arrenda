import { apiRequest } from '../../api/client';
import type {
  EmploymentType,
  LandlordDecision,
  PlanTier,
  RentCurrency,
  VerificationCheck,
} from '../../shared/types/domain';

export interface FichaBrokerHeader {
  full_name: string;
  agency_name: string | null;
  whatsapp_phone: string;
  logo_url: string | null;
  plan_tier: PlanTier;
}

export interface FichaPropertySummary {
  title: string;
  comuna: string;
  rent_amount: number;
  rent_currency: RentCurrency;
  common_expenses_clp: number;
}

export interface FichaIncomeMonth {
  period_ym: string;
  net_salary_clp: number;
  base_salary_clp?: number | null;
  variable_bonus_clp?: number | null;
}

export interface FichaParticipantSummary {
  full_name: string;
  role: 'co_applicant' | 'aval';
  employment_type: EmploymentType;
  verified_income_clp: number | null;
  summary_note?: string | null;
}

export interface FichaCommercialSummary {
  status_label: string;
  provider?: string | null;
  report_date?: string | null;
  total_overdue_clp: number;
  active_adverse_records: number;
}

export interface FichaPayload {
  share_id: string;
  application_id: string;
  include_raw_docs: boolean;
  landlord_decision: LandlordDecision;
  landlord_comment: string | null;
  decided_at: string | null;
  broker: FichaBrokerHeader;
  property: FichaPropertySummary;
  applicant: {
    full_name: string;
    employment_type: EmploymentType;
    verified_monthly_income_clp: number;
    rent_to_income_ratio: number;
    meets_requirements: boolean;
    employer_name?: string | null;
    tenure_months?: number | null;
    afp_paid_months_12m?: number | null;
  };
  income_trend: FichaIncomeMonth[];
  co_participants: FichaParticipantSummary[];
  commercial_summary: FichaCommercialSummary | null;
  verification_checks: VerificationCheck[];
  broker_notes: string | null;
}

export interface PublicFichaResponse {
  pin_required?: boolean;
  expired?: boolean;
  ficha?: FichaPayload;
}

export interface UnlockFichaResponse {
  ficha: FichaPayload;
  view_token?: string;
}

export interface FichaBundleFile {
  display_name: string;
  doc_type: string;
  download_url: string;
  expires_in_seconds: number;
}

export interface FichaBundleResponse {
  files: FichaBundleFile[];
}

export interface LandlordDecisionResponse {
  landlord_decision: LandlordDecision;
  landlord_comment: string | null;
  decided_at: string;
}

export function getPublicFicha(shareToken: string): Promise<PublicFichaResponse> {
  return apiRequest<PublicFichaResponse>(`/api/v1/public/fichas/${encodeURIComponent(shareToken)}`);
}

export function unlockPublicFicha(
  shareToken: string,
  pin: string,
): Promise<UnlockFichaResponse> {
  return apiRequest<UnlockFichaResponse>(
    `/api/v1/public/fichas/${encodeURIComponent(shareToken)}/unlock`,
    {
      method: 'POST',
      body: { pin },
    },
  );
}

export function submitLandlordDecision(
  shareToken: string,
  payload: { landlord_decision: Exclude<LandlordDecision, 'pending'>; landlord_comment?: string | null },
  viewToken?: string | null,
): Promise<LandlordDecisionResponse> {
  return apiRequest<LandlordDecisionResponse>(
    `/api/v1/public/fichas/${encodeURIComponent(shareToken)}/decision`,
    {
      method: 'POST',
      headers: viewToken ? { Authorization: `Bearer ${viewToken}` } : undefined,
      body: payload,
    },
  );
}

export function getFichaBundle(
  shareToken: string,
  viewToken?: string | null,
): Promise<FichaBundleResponse> {
  return apiRequest<FichaBundleResponse>(
    `/api/v1/public/fichas/${encodeURIComponent(shareToken)}/bundle`,
    {
      headers: viewToken ? { Authorization: `Bearer ${viewToken}` } : undefined,
    },
  );
}
