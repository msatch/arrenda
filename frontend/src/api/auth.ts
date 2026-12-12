import { useMutation } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { Broker } from '../shared/types/domain';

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
