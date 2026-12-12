import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import { applicationDetailQueryKey } from './applications';
import type { FichaPayload } from '../features/landlord/api';
import type { CreateFichaRequest, CreateFichaResponse } from '../shared/types/domain';

export function createFicha(
  applicationId: string,
  payload: CreateFichaRequest,
): Promise<CreateFichaResponse> {
  return apiRequest<CreateFichaResponse>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/fichas`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function previewFicha(applicationId: string): Promise<FichaPayload> {
  return apiRequest<FichaPayload>(
    `/api/v1/applications/${encodeURIComponent(applicationId)}/fichas/preview`,
  );
}

export function useCreateFichaMutation(applicationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateFichaRequest) => createFicha(applicationId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: applicationDetailQueryKey(applicationId),
      });
    },
  });
}

export function usePreviewFichaMutation(applicationId: string) {
  return useMutation({
    mutationFn: () => previewFicha(applicationId),
  });
}
