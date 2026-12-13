import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import { workspacesQueryKey } from './brokers';
import type {
  CreateInviteResponse,
  PublicInvitePreview,
  TeamSummaryResponse,
  WorkspaceRole,
  WorkspaceSummary,
} from '../shared/types/domain';

export const teamQueryKey = ['workspace', 'team'] as const;

export interface CreateInviteRequest {
  email: string;
  role: Exclude<WorkspaceRole, 'owner'>;
}

export function fetchTeam(): Promise<TeamSummaryResponse> {
  return apiRequest<TeamSummaryResponse>('/api/v1/workspaces/members');
}

export function createTeamInvite(payload: CreateInviteRequest): Promise<CreateInviteResponse> {
  return apiRequest<CreateInviteResponse>('/api/v1/workspaces/invites', {
    method: 'POST',
    body: payload,
  });
}

export function revokeTeamInvite(inviteId: string): Promise<void> {
  return apiRequest<void>(`/api/v1/workspaces/invites/${inviteId}`, {
    method: 'DELETE',
  });
}

export function removeTeamMember(userId: string): Promise<void> {
  return apiRequest<void>(`/api/v1/workspaces/members/${userId}`, {
    method: 'DELETE',
  });
}

export function fetchPublicInvite(token: string): Promise<PublicInvitePreview> {
  return apiRequest<PublicInvitePreview>(`/api/v1/public/invites/${encodeURIComponent(token)}`, {
    skipAuth: true,
  });
}

export function acceptTeamInvite(token: string): Promise<WorkspaceSummary> {
  return apiRequest<WorkspaceSummary>(`/api/v1/invites/${encodeURIComponent(token)}/accept`, {
    method: 'POST',
  });
}

export function useTeamQuery(enabled = true) {
  return useQuery({
    queryKey: teamQueryKey,
    queryFn: fetchTeam,
    enabled,
  });
}

export function useCreateInviteMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createTeamInvite,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamQueryKey });
    },
  });
}

export function useRevokeInviteMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeTeamInvite,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamQueryKey });
    },
  });
}

export function useRemoveMemberMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeTeamMember,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamQueryKey });
    },
  });
}

export function usePublicInviteQuery(token: string | undefined) {
  return useQuery({
    queryKey: ['public-invite', token],
    queryFn: () => fetchPublicInvite(token ?? ''),
    enabled: Boolean(token),
    retry: false,
  });
}

export function useAcceptInviteMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: acceptTeamInvite,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: workspacesQueryKey });
      void queryClient.invalidateQueries({ queryKey: teamQueryKey });
    },
  });
}
