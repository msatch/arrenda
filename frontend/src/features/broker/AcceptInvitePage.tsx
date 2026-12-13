import { useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import GroupAddOutlinedIcon from '@mui/icons-material/GroupAddOutlined';
import { useAcceptInviteMutation, usePublicInviteQuery } from '../../api/team';
import { ApiError } from '../../api/client';
import { useAuth } from '../../app/auth';
import type { WorkspaceRole } from '../../shared/types/domain';

const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  agent: 'Agente',
};

export function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAuthenticated, switchWorkspace } = useAuth();

  const { data: preview, isLoading, isError } = usePublicInviteQuery(token);
  const acceptMutation = useAcceptInviteMutation();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAccept = async () => {
    if (!token) return;
    setErrorMsg(null);
    try {
      const joined = await acceptMutation.mutateAsync(token);
      switchWorkspace(joined.broker.id, joined.broker);
      await queryClient.invalidateQueries();
      navigate('/dashboard', { replace: true });
    } catch (error) {
      setErrorMsg(
        error instanceof ApiError
          ? error.message
          : 'No pudimos aceptar la invitación. Intenta nuevamente.',
      );
    }
  };

  if (isLoading) {
    return (
      <Paper variant="outlined" sx={{ p: 4, maxWidth: 480, mx: 'auto', mt: 4 }}>
        <Stack spacing={2}>
          <Skeleton variant="text" width="70%" height={32} />
          <Skeleton variant="text" width="90%" height={20} />
          <Skeleton variant="rounded" height={44} />
        </Stack>
      </Paper>
    );
  }

  if (isError || !preview) {
    return (
      <Paper variant="outlined" sx={{ p: 4, maxWidth: 480, mx: 'auto', mt: 4 }}>
        <Stack spacing={2}>
          <Alert severity="error">
            Esta invitación no existe o fue revocada por el dueño de la corredora.
          </Alert>
          <Button component={RouterLink} to="/login" variant="outlined">
            Ir al inicio de sesión
          </Button>
        </Stack>
      </Paper>
    );
  }

  const returnPath = `/invitacion/${token ?? ''}`;

  return (
    <Paper variant="outlined" sx={{ p: 4, maxWidth: 500, mx: 'auto', mt: 4 }}>
      <Stack spacing={2.5}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <GroupAddOutlinedIcon color="primary" fontSize="large" />
          <Box>
            <Typography variant="h6" component="h1">
              Invitación de equipo
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Te invitaron a colaborar en <strong>{preview.workspace_name}</strong>
            </Typography>
          </Box>
        </Stack>

        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip label={`Rol asignado: ${ROLE_LABELS[preview.role]}`} color="primary" size="small" />
          <Chip label={preview.invited_email} variant="outlined" size="small" />
        </Stack>

        {errorMsg ? <Alert severity="error">{errorMsg}</Alert> : null}

        {preview.accepted ? (
          <Alert severity="info">Esta invitación ya fue aceptada anteriormente.</Alert>
        ) : preview.expired ? (
          <Alert severity="warning">
            Esta invitación expiró. Pide al dueño de {preview.workspace_name} que genere un enlace
            nuevo.
          </Alert>
        ) : isAuthenticated ? (
          <Button
            variant="contained"
            size="large"
            startIcon={<CheckCircleOutlineIcon />}
            disabled={acceptMutation.isPending}
            onClick={() => void handleAccept()}
          >
            {acceptMutation.isPending
              ? 'Uniéndote al equipo...'
              : `Aceptar invitación y entrar a ${preview.workspace_name}`}
          </Button>
        ) : (
          <Stack spacing={1.5}>
            <Typography variant="body2" color="text.secondary">
              Inicia sesión o crea tu cuenta personal gratuita para unirte al equipo de{' '}
              <strong>{preview.workspace_name}</strong>.
            </Typography>
            <Button
              component={RouterLink}
              to="/login"
              state={{ from: returnPath }}
              variant="contained"
              size="large"
            >
              Iniciar sesión para aceptar
            </Button>
            <Button
              component={RouterLink}
              to="/register"
              state={{ from: returnPath }}
              variant="outlined"
              size="large"
            >
              Crear cuenta gratis
            </Button>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
