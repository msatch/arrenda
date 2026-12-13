import { useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import CreditCardOutlinedIcon from '@mui/icons-material/CreditCardOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import GroupAddOutlinedIcon from '@mui/icons-material/GroupAddOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import {
  useCreateInviteMutation,
  useRemoveMemberMutation,
  useRevokeInviteMutation,
  useTeamQuery,
} from '../../api/team';
import { ApiError } from '../../api/client';
import type { WorkspaceRole } from '../../shared/types/domain';
import { designTokens } from '../../theme';

const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Dueño',
  admin: 'Admin',
  agent: 'Agente',
};

export function TeamPage() {
  const { data: team, isLoading, isError, refetch } = useTeamQuery();
  const createInviteMutation = useCreateInviteMutation();
  const revokeInviteMutation = useRevokeInviteMutation();
  const removeMemberMutation = useRemoveMemberMutation();

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'agent' | 'admin'>('agent');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const canManageTeam = team?.current_role === 'owner' || team?.current_role === 'admin';
  const atSeatLimit = team ? team.seats_used >= team.seat_limit : false;

  const buildInviteUrl = (token: string) => `${window.location.origin}/invitacion/${token}`;

  const handleInviteSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    try {
      const created = await createInviteMutation.mutateAsync({
        email: email.trim(),
        role,
      });
      setEmail('');
      setRole('agent');
      setFeedback({
        type: 'success',
        text: `Invitación creada para ${created.invite.email}. Comparte el enlace privado por WhatsApp o correo.`,
      });
    } catch (error) {
      const text =
        error instanceof ApiError
          ? error.message
          : 'No pudimos crear la invitación. Intenta nuevamente.';
      setFeedback({ type: 'error', text });
    }
  };

  const handleCopyInvite = async (inviteId: string, token: string) => {
    const url = buildInviteUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(inviteId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setFeedback({ type: 'error', text: `Copia manualmente este enlace: ${url}` });
    }
  };

  const handleWhatsAppShare = (invitedEmail: string, token: string) => {
    const url = buildInviteUrl(token);
    const text = `¡Hola! Te invité a sumarte a nuestro equipo en Arrendatario Express (${invitedEmail}). Acepta tu acceso aquí: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleRevokeInvite = async (inviteId: string) => {
    setFeedback(null);
    try {
      await revokeInviteMutation.mutateAsync(inviteId);
      setFeedback({ type: 'success', text: 'Invitación revocada correctamente.' });
    } catch (error) {
      const text =
        error instanceof ApiError ? error.message : 'No pudimos revocar la invitación.';
      setFeedback({ type: 'error', text });
    }
  };

  const handleRemoveMember = async (userId: string, memberName: string) => {
    setFeedback(null);
    try {
      await removeMemberMutation.mutateAsync(userId);
      setFeedback({
        type: 'success',
        text: `${memberName} fue removido del equipo. Su acceso a los datos de esta corredora fue revocado de inmediato.`,
      });
    } catch (error) {
      const text =
        error instanceof ApiError ? error.message : 'No pudimos remover al integrante.';
      setFeedback({ type: 'error', text });
    }
  };

  if (isLoading) {
    return (
      <Stack spacing={3} maxWidth="md" aria-busy="true" aria-label="Cargando equipo">
        <Skeleton variant="text" width={240} height={36} />
        <Skeleton variant="rounded" height={88} />
        <Skeleton variant="rounded" height={220} />
      </Stack>
    );
  }

  if (isError || !team) {
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={() => void refetch()}>
            Reintentar
          </Button>
        }
      >
        No pudimos cargar los integrantes de tu corredora.
      </Alert>
    );
  }

  return (
    <Stack spacing={3} maxWidth="md">
      <Box>
        <Typography variant="h5" component="h1" sx={{ mb: 0.5 }}>
          Equipo y asientos
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Invita corredores o administradores a trabajar bajo la marca, propiedades y créditos de
          esta corredora sin compartir contraseñas.
        </Typography>
      </Box>

      {/* Seat quota card */}
      <Paper variant="outlined" sx={{ p: 2.5, bgcolor: designTokens.surfaceWhite }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          justifyContent="space-between"
        >
          <Box>
            <Typography variant="caption" color="text.secondary">
              Capacidad de equipo
            </Typography>
            <Typography variant="h6" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {team.seats_used} de {team.seat_limit}{' '}
              {team.seat_limit === 1 ? 'asiento usado' : 'asientos usados'}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <Chip
              label={`Tu rol: ${ROLE_LABELS[team.current_role]}`}
              size="small"
              variant="outlined"
            />
            {team.seat_limit <= 1 ? (
              <Button
                component={RouterLink}
                to="/dashboard/planes"
                size="small"
                variant="contained"
                startIcon={<CreditCardOutlinedIcon fontSize="small" />}
              >
                Subir a Plan Pro (3 asientos)
              </Button>
            ) : null}
          </Stack>
        </Stack>
      </Paper>

      {feedback ? <Alert severity={feedback.type}>{feedback.text}</Alert> : null}

      {/* Invite form */}
      {canManageTeam ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Stack spacing={2}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              Invitar nuevo integrante
            </Typography>

            {atSeatLimit ? (
              <Alert
                severity="warning"
                action={
                  <Button
                    component={RouterLink}
                    to="/dashboard/planes"
                    color="inherit"
                    size="small"
                  >
                    Ver planes
                  </Button>
                }
              >
                Alcanzaste el límite de {team.seat_limit}{' '}
                {team.seat_limit === 1 ? 'asiento' : 'asientos'} de tu plan actual. Actualiza a{' '}
                <strong>Plan Pro / Corredora</strong> para sumar hasta 3 integrantes.
              </Alert>
            ) : (
              <Box component="form" onSubmit={handleInviteSubmit}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="stretch">
                  <TextField
                    label="Correo electrónico"
                    type="email"
                    placeholder="corredor@tuagencia.cl"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    size="small"
                    sx={{ flex: 1 }}
                  />
                  <FormControl size="small" sx={{ minWidth: 150 }}>
                    <InputLabel id="invite-role-label">Rol</InputLabel>
                    <Select
                      labelId="invite-role-label"
                      label="Rol"
                      value={role}
                      onChange={(e) => setRole(e.target.value as 'agent' | 'admin')}
                    >
                      <MenuItem value="agent">Agente</MenuItem>
                      {team.current_role === 'owner' ? (
                        <MenuItem value="admin">Administrador</MenuItem>
                      ) : null}
                    </Select>
                  </FormControl>
                  <Button
                    type="submit"
                    variant="contained"
                    startIcon={<GroupAddOutlinedIcon />}
                    disabled={createInviteMutation.isPending}
                    sx={{ whiteSpace: 'nowrap' }}
                  >
                    {createInviteMutation.isPending ? 'Creando...' : 'Generar enlace'}
                  </Button>
                </Stack>
              </Box>
            )}
          </Stack>
        </Paper>
      ) : null}

      {/* Active members */}
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
          Integrantes activos ({team.members.length})
        </Typography>
        <List disablePadding>
          {team.members.map((member, idx) => {
            const canRemove =
              member.role !== 'owner' &&
              (team.current_role === 'owner' ||
                (team.current_role === 'admin' && member.role === 'agent'));

            return (
              <Box key={member.id}>
                {idx > 0 ? <Divider /> : null}
                <ListItem
                  disableGutters
                  secondaryAction={
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip
                        label={ROLE_LABELS[member.role]}
                        size="small"
                        color={member.role === 'owner' ? 'primary' : 'default'}
                        variant={member.role === 'owner' ? 'filled' : 'outlined'}
                      />
                      {canRemove ? (
                        <Tooltip title="Remover del equipo">
                          <IconButton
                            edge="end"
                            size="small"
                            color="error"
                            aria-label={`Remover a ${member.full_name}`}
                            disabled={removeMemberMutation.isPending}
                            onClick={() => void handleRemoveMember(member.user_id, member.full_name)}
                          >
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      ) : null}
                    </Stack>
                  }
                >
                  <ListItemText
                    primary={member.full_name}
                    secondary={member.email}
                    primaryTypographyProps={{ fontWeight: 600, variant: 'body2' }}
                    secondaryTypographyProps={{ variant: 'caption' }}
                  />
                </ListItem>
              </Box>
            );
          })}
        </List>
      </Paper>

      {/* Pending invites */}
      {team.pending_invites.length > 0 ? (
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
            Invitaciones pendientes ({team.pending_invites.length})
          </Typography>
          <List disablePadding>
            {team.pending_invites.map((invite, idx) => (
              <Box key={invite.id}>
                {idx > 0 ? <Divider /> : null}
                <ListItem
                  disableGutters
                  secondaryAction={
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<ContentCopyOutlinedIcon fontSize="small" />}
                        onClick={() => void handleCopyInvite(invite.id, invite.token)}
                      >
                        {copiedId === invite.id ? 'Copiado' : 'Copiar enlace'}
                      </Button>
                      <Tooltip title="Enviar por WhatsApp">
                        <IconButton
                          size="small"
                          color="success"
                          aria-label="Compartir por WhatsApp"
                          onClick={() => handleWhatsAppShare(invite.email, invite.token)}
                        >
                          <WhatsAppIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {canManageTeam ? (
                        <Tooltip title="Revocar invitación">
                          <IconButton
                            size="small"
                            color="error"
                            aria-label={`Revocar invitación para ${invite.email}`}
                            disabled={revokeInviteMutation.isPending}
                            onClick={() => void handleRevokeInvite(invite.id)}
                          >
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      ) : null}
                    </Stack>
                  }
                >
                  <ListItemText
                    primary={invite.email}
                    secondary={`Rol: ${ROLE_LABELS[invite.role]} · Vence en 7 días`}
                    primaryTypographyProps={{ fontWeight: 600, variant: 'body2' }}
                    secondaryTypographyProps={{ variant: 'caption' }}
                  />
                </ListItem>
              </Box>
            ))}
          </List>
        </Paper>
      ) : null}
    </Stack>
  );
}
