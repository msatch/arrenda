import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  Broker,
  LogoUploadResponse,
  WorkspacesListResponse,
  WorkspaceSummary,
} from '../shared/types/domain';

export const brokerMeQueryKey = ['broker', 'me'] as const;
export const workspacesQueryKey = ['workspaces'] as const;

export interface UpdateBrokerRequest {
  full_name?: string;
  agency_name?: string | null;
  whatsapp_phone?: string;
  logo_url?: string | null;
  tax_rut?: string | null;
  razon_social?: string | null;
}

export interface CreateWorkspaceRequest {
  agency_name: string;
  full_name?: string;
  whatsapp_phone: string;
  tax_rut?: string | null;
  razon_social?: string | null;
}

export function fetchBrokerMe(): Promise<Broker> {
  return apiRequest<Broker>('/api/v1/brokers/me');
}

export function updateBrokerMe(payload: UpdateBrokerRequest): Promise<Broker> {
  return apiRequest<Broker>('/api/v1/brokers/me', {
    method: 'PATCH',
    body: payload,
  });
}

export function fetchWorkspaces(): Promise<WorkspacesListResponse> {
  return apiRequest<WorkspacesListResponse>('/api/v1/workspaces');
}

export function createWorkspace(payload: CreateWorkspaceRequest): Promise<WorkspaceSummary> {
  return apiRequest<WorkspaceSummary>('/api/v1/workspaces', {
    method: 'POST',
    body: payload,
  });
}

export function requestLogoUpload(contentType: string): Promise<LogoUploadResponse> {
  return apiRequest<LogoUploadResponse>('/api/v1/brokers/me/logo-upload', {
    method: 'POST',
    body: { content_type: contentType },
  });
}

export function useBrokerMeQuery(enabled = true) {
  return useQuery({
    queryKey: brokerMeQueryKey,
    queryFn: fetchBrokerMe,
    enabled,
  });
}

export function useWorkspacesQuery(enabled = true) {
  return useQuery({
    queryKey: workspacesQueryKey,
    queryFn: fetchWorkspaces,
    enabled,
  });
}

export function useCreateWorkspaceMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createWorkspace,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: workspacesQueryKey });
    },
  });
}

export function useUpdateBrokerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateBrokerMe,
    onSuccess: (broker) => {
      queryClient.setQueryData(brokerMeQueryKey, broker);
      void queryClient.invalidateQueries({ queryKey: workspacesQueryKey });
    },
  });
}

export function useLogoUploadMutation() {
  return useMutation({
    mutationFn: requestLogoUpload,
  });
}
