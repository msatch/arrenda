import { useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { HealthResponse } from '../shared/types/domain';

export const healthQueryKey = ['health'] as const;

export function fetchHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/api/v1/health');
}

export function useHealthQuery() {
  return useQuery({
    queryKey: healthQueryKey,
    queryFn: fetchHealth,
    retry: false,
  });
}
