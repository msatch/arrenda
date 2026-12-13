/**
 * Wire-format TypeScript DTOs aligned 1-to-1 with:
 * - `backend/src/domain/entities.rs`
 * - `backend/src/application/health_service.rs`
 * - `specs/00-api-contracts.md`
 */

export type PlanTier = 'free' | 'independiente' | 'pro' | 'prepago';

export type WorkspaceRole = 'owner' | 'admin' | 'agent';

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
  seat_limit?: number;
  tax_rut?: string | null;
  razon_social?: string | null;
  created_at: string;
}

export interface WorkspaceSummary {
  broker: Broker;
  role: WorkspaceRole;
}

export interface WorkspacesListResponse {
  active_workspace_id: string;
  workspaces: WorkspaceSummary[];
}

export interface WorkspaceMemberDetail {
  id: string;
  user_id: string;
  broker_id: string;
  email: string;
  full_name: string;
  role: WorkspaceRole;
  created_at: string;
}

export interface WorkspaceInvite {
  id: string;
  broker_id: string;
  email: string;
  role: WorkspaceRole;
  token: string;
  invited_by: string;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

export interface TeamSummaryResponse {
  workspace_id: string;
  seat_limit: number;
  seats_used: number;
  current_role: WorkspaceRole;
  members: WorkspaceMemberDetail[];
  pending_invites: WorkspaceInvite[];
}

export interface CreateInviteResponse {
  invite: WorkspaceInvite;
  invite_url: string;
}

export interface PublicInvitePreview {
  workspace_name: string;
  invited_email: string;
  role: WorkspaceRole;
  expired: boolean;
  accepted: boolean;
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

export interface Extraction {
  id: string;
  document_id: string;
  schema_version: string;
  confidence: number;
  raw_json: Record<string, unknown>;
  extracted_at: string;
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

export interface AuthProvidersResponse {
  google_enabled: boolean;
}

export interface GoogleExchangeResponse {
  access_token: string;
  broker: Broker;
  workspaces?: WorkspaceSummary[];
  return_to: string;
}

export interface ApplicationSummary {
  id: string;
  property_id: string;
  status: ApplicationStatus;
  prequal_passed: boolean | null;
  primary_name: string;
  primary_rut: string | null;
  employment_type: EmploymentType;
  declared_income_clp: number | null;
  verified_income_clp: number | null;
  income_ratio: number | null;
  docs_completed: number;
  docs_required: number;
  pass_count: number;
  amber_count: number;
  red_count: number;
  landlord_decision: LandlordDecision | null;
  desired_move_in_date: string | null;
  has_pets: boolean;
  created_at: string;
}

export interface VerificationSummary {
  pass_count: number;
  amber_count: number;
  red_count: number;
  verified_income_clp: number | null;
  income_ratio: number | null;
}

export interface ApplicationDetail {
  application: Application;
  property: Property;
  participants: Participant[];
  documents: Document[];
  extractions: Extraction[];
  verification_checks: VerificationCheck[];
  latest_share: LandlordShare | null;
  summary?: VerificationSummary;
}

export interface CandidateComparison {
  application_id: string;
  primary_name: string;
  status: ApplicationStatus;
  employment_type: EmploymentType;
  verified_income_clp: number | null;
  income_ratio: number | null;
  afp_months_paid: number | null;
  commercial_status: string;
  has_co_applicant: boolean;
  has_aval: boolean;
  desired_move_in_date: string | null;
  has_pets: boolean;
  active_amber_count: number;
  active_red_count: number;
  dismissed_count: number;
}

export interface MissingDocsMessage {
  whatsapp_phone: string;
  missing_docs: string[];
  message_text: string;
  whatsapp_url: string;
}

export interface PrefillPropertyResponse {
  title: string | null;
  comuna: string | null;
  rent_amount: number | null;
  rent_currency: RentCurrency | null;
  common_expenses_clp: number | null;
  pets_allowed: boolean | null;
}

export interface PresignViewResponse {
  view_url: string;
  expires_in_seconds: number;
}

export interface LogoUploadResponse {
  upload_url: string;
  logo_url: string;
  expires_in_seconds: number;
}

export interface CreateFichaRequest {
  pin: string | null;
  include_raw_docs: boolean;
  expires_in_days: number;
}

export interface CreateFichaResponse {
  share: LandlordShare;
  share_url: string;
  whatsapp_message: string;
}

export type BillingProvider = 'mercadopago' | 'flow';

export interface PlanOffer {
  plan_tier: PlanTier;
  name: string;
  price_clp: number;
  billing_period: string;
  credits: number;
  description: string;
}

export interface BillingSummary {
  plan_tier: PlanTier;
  credits_remaining: number;
  plans: PlanOffer[];
}

export interface CreateCheckoutRequest {
  plan_tier: Exclude<PlanTier, 'free'>;
  provider: BillingProvider;
}

export interface CreateCheckoutResponse {
  checkout_id: string;
  checkout_url: string;
  provider: BillingProvider;
  amount_clp: number;
  credits_to_grant: number;
  status: string;
}
