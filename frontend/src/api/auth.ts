import { useMutation, useQuery } from '@tanstack/react-query';
import { API_BASE_URL, apiRequest } from './client';
import type {
  AuthProvidersResponse,
  Broker,
  GoogleExchangeResponse,
  WorkspaceSummary,
} from '../shared/types/domain';

export interface RegisterRequest {
  email: string;
  password: string;
  full_name: string;
  agency_name?: string | null;
  whatsapp_phone: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  access_token: string;
  broker: Broker;
  workspaces?: WorkspaceSummary[];
}

export function registerBroker(payload: RegisterRequest): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/v1/auth/register', {
    method: 'POST',
    body: payload,
    skipAuth: true,
  });
}

export function loginBroker(payload: LoginRequest): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: payload,
    skipAuth: true,
  });
}

export function fetchAuthProviders(): Promise<AuthProvidersResponse> {
  return apiRequest<AuthProvidersResponse>('/api/v1/auth/providers', {
    method: 'GET',
    skipAuth: true,
  });
}

export function exchangeGoogleTicket(ticket: string): Promise<GoogleExchangeResponse> {
  return apiRequest<GoogleExchangeResponse>('/api/v1/auth/google/exchange', {
    method: 'POST',
    body: { ticket },
    skipAuth: true,
  });
}

export function getGoogleOAuthStartUrl(returnTo = '/dashboard'): string {
  const safeReturnTo =
    returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/dashboard';
  return `${API_BASE_URL}/api/v1/auth/google/start?return_to=${encodeURIComponent(safeReturnTo)}`;
}

export function useAuthProvidersQuery() {
  return useQuery({
    queryKey: ['auth-providers'],
    queryFn: fetchAuthProviders,
    staleTime: 60_000,
    retry: false,
  });
}

export function useRegisterMutation() {
  return useMutation({
    mutationFn: registerBroker,
  });
}

export function useLoginMutation() {
  return useMutation({
    mutationFn: loginBroker,
  });
}

export function useGoogleExchangeMutation() {
  return useMutation({
    mutationFn: exchangeGoogleTicket,
  });
}
