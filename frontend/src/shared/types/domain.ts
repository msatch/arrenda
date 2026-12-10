/**
 * Wire-format TypeScript DTOs aligned 1-to-1 with:
 * - `backend/src/domain/entities.rs`
 * - `backend/src/application/health_service.rs`
 */

export type PlanTier = 'free' | 'independiente' | 'pro' | 'prepago';

export type RentCurrency = 'CLP' | 'UF';

export type AvalPolicy = 'always_required' | 'if_needed' | 'not_required';

export type PropertyStatus = 'active' | 'paused' | 'rented' | 'archived';

export type ApplicationStatus =
  | 'prequalifying'
  | 'incomplete_docs'
  | 'ready_for_review'
  | 'sent_to_landlord'
  | 'approved'
  | 'rejected';

export type ParticipantRole = 'primary' | 'co_applicant' | 'aval';

export type EmploymentType = 'dependent' | 'independent' | 'mixed';

export type DocumentType =
  | 'cedula'
  | 'liquidacion'
  | 'afp_12m'
  | 'contrato'
  | 'carpeta_sii'
  | 'f22'
  | 'boletas'
  | 'f29'
  | 'dicom_cmf';

export type DocumentUploadStatus =
  | 'uploaded'
  | 'processing'
  | 'valid'
  | 'rejected_unreadable'
  | 'wrong_type';

export type VerificationSeverity = 'pass' | 'amber' | 'red';

export type LandlordDecision = 'pending' | 'approved' | 'more_info' | 'rejected';

export interface Broker {
  id: string;
  user_id: string;
  full_name: string;
  agency_name: string | null;
  whatsapp_phone: string;
  logo_url: string | null;
  plan_tier: PlanTier;
  credits_remaining: number;
  created_at: string;
}

export interface PropertyRules {
  income_multiplier: number;
  include_gc: boolean;
  allow_co_applicant: boolean;
  aval_policy: AvalPolicy;
  min_tenure_months: number;
  required_docs: DocumentType[];
}

export interface Property {
  id: string;
  broker_id: string;
  slug: string;
  source_url: string | null;
  title: string;
  comuna: string;
  rent_amount: number;
  rent_currency: RentCurrency;
  common_expenses_clp: number;
  pets_allowed: boolean;
  available_from: string | null;
  rules: PropertyRules;
  status: PropertyStatus;
  created_at: string;
}

export interface Application {
  id: string;
  property_id: string;
  broker_id: string;
  status: ApplicationStatus;
  prequal_passed: boolean | null;
  prequal_answers: Record<string, unknown>;
  resume_token: string;
  consent_accepted_at: string | null;
  broker_notes: string | null;
  created_at: string;
}

export interface Participant {
  id: string;
  application_id: string;
  broker_id: string;
  role: ParticipantRole;
  employment_type: EmploymentType;
  full_name: string;
  rut: string | null;
  email: string | null;
  whatsapp_phone: string | null;
  declared_income_clp: number | null;
  delegate_token: string | null;
  created_at: string;
}

export interface Document {
  id: string;
  participant_id: string;
  broker_id: string;
  doc_type: DocumentType;
  storage_path: string;
  mime_type: string;
  upload_status: DocumentUploadStatus;
  rejection_reason: string | null;
  uploaded_at: string;
  expires_at: string;
}

export interface VerificationCheck {
  id: string;
  application_id: string;
  broker_id: string;
  check_code: string;
  severity: VerificationSeverity;
  title: string;
  detail: string;
  broker_override_note: string | null;
  broker_dismissed: boolean;
  computed_at: string;
}

export interface LandlordShare {
  id: string;
  application_id: string;
  broker_id: string;
  share_token: string;
  pin_hash: string | null;
  include_raw_docs: boolean;
  expires_at: string;
  landlord_decision: LandlordDecision;
  landlord_comment: string | null;
  decided_at: string | null;
  created_at: string;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  stage: string;
  database_configured: boolean;
  timestamp: string;
}
