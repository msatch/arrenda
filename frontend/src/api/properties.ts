import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  ApplicationStatus,
  ApplicationSummary,
  CandidateComparison,
  PrefillPropertyResponse,
  Property,
  PropertyRules,
  PropertyStatus,
  RentCurrency,
} from '../shared/types/domain';

export const propertiesQueryKey = (status?: PropertyStatus) =>
  ['properties', status ?? 'all'] as const;

export const propertyQueryKey = (id: string) => ['property', id] as const;

export const propertyApplicationsQueryKey = (
  propertyId: string,
  status?: ApplicationStatus,
) => ['property', propertyId, 'applications', status ?? 'all'] as const;

export interface CreatePropertyRequest {
  source_url?: string | null;
  title: string;
  comuna: string;
  rent_amount: number;
  rent_currency: RentCurrency;
  common_expenses_clp: number;
  pets_allowed: boolean;
  available_from?: string | null;
  slug?: string;
  rules: PropertyRules;
}

export interface UpdatePropertyRequest {
  title?: string;
  comuna?: string;
  rent_amount?: number;
  rent_currency?: RentCurrency;
  common_expenses_clp?: number;
  pets_allowed?: boolean;
  available_from?: string | null;
  rules?: PropertyRules;
  status?: PropertyStatus;
}

export function fetchProperties(status?: PropertyStatus): Promise<{ items: Property[] }> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest<{ items: Property[] }>(`/api/v1/properties${qs}`);
}

export function fetchProperty(id: string): Promise<Property> {
  return apiRequest<Property>(`/api/v1/properties/${encodeURIComponent(id)}`);
}

export function createProperty(payload: CreatePropertyRequest): Promise<Property> {
  return apiRequest<Property>('/api/v1/properties', {
    method: 'POST',
    body: payload,
  });
}

export function updateProperty(
  id: string,
  payload: UpdatePropertyRequest,
): Promise<Property> {
  return apiRequest<Property>(`/api/v1/properties/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export function prefillPropertyUrl(url: string): Promise<PrefillPropertyResponse> {
  return apiRequest<PrefillPropertyResponse>('/api/v1/properties/prefill-url', {
    method: 'POST',
    body: { url },
  });
}

export function fetchPropertyApplications(
  propertyId: string,
  status?: ApplicationStatus,
): Promise<{ items: ApplicationSummary[] }> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest<{ items: ApplicationSummary[] }>(
    `/api/v1/properties/${encodeURIComponent(propertyId)}/applications${qs}`,
  );
}

export function fetchCandidateComparison(
  propertyId: string,
  ids: string[],
): Promise<{ property: Property; candidates: CandidateComparison[] }> {
  const qs = `?ids=${encodeURIComponent(ids.join(','))}`;
  return apiRequest<{ property: Property; candidates: CandidateComparison[] }>(
    `/api/v1/properties/${encodeURIComponent(propertyId)}/compare${qs}`,
  );
}

export function usePropertiesQuery(status?: PropertyStatus) {
  return useQuery({
    queryKey: propertiesQueryKey(status),
    queryFn: () => fetchProperties(status),
  });
}

export function usePropertyQuery(id: string) {
  return useQuery({
    queryKey: propertyQueryKey(id),
    queryFn: () => fetchProperty(id),
    enabled: Boolean(id),
  });
}

export function useCreatePropertyMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createProperty,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}

export function useUpdatePropertyMutation(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: UpdatePropertyRequest) => updateProperty(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(propertyQueryKey(id), updated);
      void queryClient.invalidateQueries({ queryKey: ['properties'] });
    },
  });
}

export function usePrefillPropertyUrlMutation() {
  return useMutation({
    mutationFn: prefillPropertyUrl,
  });
}

export function usePropertyApplicationsQuery(
  propertyId: string,
  status?: ApplicationStatus,
) {
  return useQuery({
    queryKey: propertyApplicationsQueryKey(propertyId, status),
    queryFn: () => fetchPropertyApplications(propertyId, status),
    enabled: Boolean(propertyId),
  });
}

export function useCompareCandidatesQuery(propertyId: string, ids: string[]) {
  return useQuery({
    queryKey: ['property', propertyId, 'compare', ids.join(',')],
    queryFn: () => fetchCandidateComparison(propertyId, ids),
    enabled: Boolean(propertyId) && ids.length >= 2,
  });
}
