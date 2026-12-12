import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { Broker, LogoUploadResponse } from '../shared/types/domain';

export const brokerMeQueryKey = ['broker', 'me'] as const;

export interface UpdateBrokerRequest {
  full_name?: string;
  agency_name?: string | null;
  whatsapp_phone?: string;
  logo_url?: string | null;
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

export function useUpdateBrokerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateBrokerMe,
    onSuccess: (broker) => {
      queryClient.setQueryData(brokerMeQueryKey, broker);
    },
  });
}

export function useLogoUploadMutation() {
  return useMutation({
    mutationFn: requestLogoUpload,
  });
}
