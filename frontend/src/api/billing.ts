import { useMutation, useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  BillingSummary,
  CreateCheckoutRequest,
  CreateCheckoutResponse,
} from '../shared/types/domain';

export const billingSummaryQueryKey = ['billing', 'summary'] as const;

export function fetchBillingSummary(): Promise<BillingSummary> {
  return apiRequest<BillingSummary>('/api/v1/billing/summary');
}

export function createCheckout(
  payload: CreateCheckoutRequest,
): Promise<CreateCheckoutResponse> {
  return apiRequest<CreateCheckoutResponse>('/api/v1/billing/checkout', {
    method: 'POST',
    body: payload,
  });
}

export function useBillingSummaryQuery() {
  return useQuery({
    queryKey: billingSummaryQueryKey,
    queryFn: fetchBillingSummary,
  });
}

export function useCreateCheckoutMutation() {
  return useMutation({
    mutationFn: createCheckout,
  });
}
