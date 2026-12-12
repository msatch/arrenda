import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  Application,
  ApplicationDetail,
  ApplicationStatus,
  MissingDocsMessage,
  PresignViewResponse,
  VerificationCheck,
  VerificationSummary,
} from '../shared/types/domain';

export const applicationDetailQueryKey = (id: string) => ['application', id] as const;

export interface UpdateApplicationRequest {
  status?: ApplicationStatus;
  broker_notes?: string | null;
}

export interface UpdateVerificationCheckRequest {
  broker_dismissed: boolean;
  broker_override_note: string | null;
}

export function fetchApplicationDetail(id: string): Promise<ApplicationDetail> {
  return apiRequest<ApplicationDetail>(`/api/v1/applications/${encodeURIComponent(id)}`);
}

export function updateApplication(
  id: string,
  payload: UpdateApplicationRequest,
): Promise<Application> {
  return apiRequest<Application>(`/api/v1/applications/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function fetchMissingDocsMessage(id: string): Promise<MissingDocsMessage> {
  return apiRequest<MissingDocsMessage>(
    `/api/v1/applications/${encodeURIComponent(id)}/missing-docs-message`,
  );
}

export function runApplicationVerification(
  id: string,
): Promise<{ checks: VerificationCheck[]; summary: VerificationSummary }> {
  return apiRequest<{ checks: VerificationCheck[]; summary: VerificationSummary }>(
    `/api/v1/applications/${encodeURIComponent(id)}/verify`,
    { method: 'POST' },
  );
}

export function updateVerificationCheck(
  applicationId: string,
  checkId: string,
  payload: UpdateVerificationCheckRequest,
): Promise<VerificationCheck> {
  return apiRequest<VerificationCheck>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/checks/${encodeURIComponent(checkId)}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export function presignDocumentView(documentId: string): Promise<PresignViewResponse> {
  return apiRequest<PresignViewResponse>(
    `/api/v1/documents/${encodeURIComponent(documentId)}/presign-view`,
  );
}

export function useApplicationDetailQuery(id: string) {
  return useQuery({
    queryKey: applicationDetailQueryKey(id),
    queryFn: () => fetchApplicationDetail(id),
    enabled: Boolean(id),
  });
}

export function useUpdateApplicationMutation(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdateApplicationRequest) => updateApplication(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: applicationDetailQueryKey(id) });
      void queryClient.invalidateQueries({ queryKey: ['property'] });
    },
  });
}

export function useMissingDocsMessageQuery(id: string | null) {
  return useQuery({
    queryKey: ['application', id, 'missing-docs-message'],
    queryFn: () => fetchMissingDocsMessage(id as string),
    enabled: Boolean(id),
  });
}

export function useRunVerificationMutation(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => runApplicationVerification(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: applicationDetailQueryKey(id) });
    },
  });
}

export function useUpdateVerificationCheckMutation(applicationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      checkId,
      payload,
    }: {
      checkId: string;
      payload: UpdateVerificationCheckRequest;
    }) => updateVerificationCheck(applicationId, checkId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: applicationDetailQueryKey(applicationId),
      });
    },
  });
}

export function usePresignDocumentViewMutation() {
  return useMutation({
    mutationFn: presignDocumentView,
  });
}
