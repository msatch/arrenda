import { apiRequest } from '../../api/client';
import type {
  Application,
  Document,
  DocumentType,
  EmploymentType,
  Participant,
  ParticipantRole,
  Property,
} from '../../shared/types/domain';

export interface PublicBrokerBranding {
  full_name: string;
  agency_name: string | null;
  whatsapp_phone: string;
  logo_url: string | null;
}

export interface PublicPropertyResponse {
  property: Property;
  broker: PublicBrokerBranding;
}

export interface CreatePublicApplicationRequest {
  full_name: string;
  whatsapp_phone: string;
  email: string;
  rut?: string | null;
  desired_move_in_date: string;
  occupants_count: number;
  has_pets: boolean;
  pet_details?: string | null;
  employment_type: EmploymentType;
  declared_income_clp: number;
  will_complement_income: boolean;
  partner_declared_income_clp?: number | null;
  has_aval: boolean;
  consent_accepted: boolean;
}

export interface CreatePublicApplicationResponse {
  application: Application;
  participant: Participant;
  resume_token: string;
  prequal_passed: boolean;
  soft_filter_reasons?: string[];
}

export interface DelegateProgressSummary {
  participant_id: string;
  full_name: string;
  role: ParticipantRole;
  employment_type: EmploymentType;
  delegate_token: string | null;
  completed_docs: number;
  required_docs: number;
}

export interface ResumeApplicationResponse {
  application: Application;
  property: Property;
  broker: PublicBrokerBranding;
  primary_participant: Participant;
  participants: Participant[];
  documents: Document[];
  required_docs?: DocumentType[];
  delegate_summaries?: DelegateProgressSummary[];
}

export interface AddParticipantRequest {
  role: Exclude<ParticipantRole, 'primary'>;
  full_name: string;
  employment_type: EmploymentType;
  email?: string | null;
  whatsapp_phone?: string | null;
}

export interface AddParticipantResponse {
  participant: Participant;
  delegate_token: string;
  delegate_url: string;
}

export interface DelegatePortalResponse {
  participant: Participant;
  property: Pick<Property, 'title' | 'comuna' | 'rules'>;
  broker: PublicBrokerBranding;
  documents: Document[];
  required_docs?: DocumentType[];
  consent_accepted_at?: string | null;
}

export interface PresignUploadRequest {
  token_type: 'resume' | 'delegate';
  token: string;
  participant_id: string;
  doc_type: DocumentType;
  mime_type: 'application/pdf' | 'image/jpeg' | 'image/png';
  file_size_bytes: number;
}

export interface PresignUploadResponse {
  document_id: string;
  upload_url: string;
  storage_path: string;
  expires_in_seconds: number;
}

export interface CompleteUploadRequest {
  token_type: 'resume' | 'delegate';
  token: string;
}

export interface CompleteUploadResponse {
  document: Document;
  sanity_feedback: string | null;
}

export function getPublicProperty(slug: string): Promise<PublicPropertyResponse> {
  return apiRequest<PublicPropertyResponse>(`/api/v1/public/properties/${encodeURIComponent(slug)}`);
}

export function createPublicApplication(
  slug: string,
  payload: CreatePublicApplicationRequest,
): Promise<CreatePublicApplicationResponse> {
  return apiRequest<CreatePublicApplicationResponse>(
    `/api/v1/public/properties/${encodeURIComponent(slug)}/applications`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function getResumeApplication(resumeToken: string): Promise<ResumeApplicationResponse> {
  return apiRequest<ResumeApplicationResponse>(
    `/api/v1/public/apply/${encodeURIComponent(resumeToken)}`,
  );
}

export function acceptApplicationConsent(
  resumeToken: string,
): Promise<{ consent_accepted_at: string }> {
  return apiRequest<{ consent_accepted_at: string }>(
    `/api/v1/public/apply/${encodeURIComponent(resumeToken)}/consent`,
    {
      method: 'PATCH',
      body: { consent_accepted: true },
    },
  );
}

export function addDelegateParticipant(
  resumeToken: string,
  payload: AddParticipantRequest,
): Promise<AddParticipantResponse> {
  return apiRequest<AddParticipantResponse>(
    `/api/v1/public/apply/${encodeURIComponent(resumeToken)}/participants`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function getDelegatePortal(delegateToken: string): Promise<DelegatePortalResponse> {
  return apiRequest<DelegatePortalResponse>(
    `/api/v1/public/delegate/${encodeURIComponent(delegateToken)}`,
  );
}

export function presignPublicDocumentUpload(
  payload: PresignUploadRequest,
): Promise<PresignUploadResponse> {
  return apiRequest<PresignUploadResponse>('/api/v1/public/documents/presign-upload', {
    method: 'POST',
    body: payload,
  });
}

export async function uploadFileToPresignedUrl(uploadUrl: string, file: File): Promise<void> {
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type,
    },
    body: file,
  });

  if (!response.ok) {
    throw new Error(`No se pudo subir el archivo (${response.status}).`);
  }
}

export function completePublicDocumentUpload(
  documentId: string,
  payload: CompleteUploadRequest,
): Promise<CompleteUploadResponse> {
  return apiRequest<CompleteUploadResponse>(
    `/api/v1/public/documents/${encodeURIComponent(documentId)}/complete`,
    {
      method: 'POST',
      body: payload,
    },
  );
}
