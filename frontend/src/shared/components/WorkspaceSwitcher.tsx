import { useState, type FormEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddBusinessOutlinedIcon from '@mui/icons-material/AddBusinessOutlined';
import BusinessOutlinedIcon from '@mui/icons-material/BusinessOutlined';
import CheckOutlinedIcon from '@mui/icons-material/CheckOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import { useCreateWorkspaceMutation, useWorkspacesQuery } from '../../api/brokers';
import { ApiError } from '../../api/client';
import { useAuth } from '../../app/auth';
import type { WorkspaceRole, WorkspaceSummary } from '../types/domain';
import { designTokens } from '../../theme';

const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Dueño',
  admin: 'Admin',
  agent: 'Agente',
};

interface WorkspaceSwitcherProps {
  fullWidth?: boolean;
  onSelect?: () => void;
}

export function WorkspaceSwitcher({ fullWidth = false, onSelect }: WorkspaceSwitcherProps) {
  const { isAuthenticated, broker, activeWorkspaceId, switchWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data: workspacesData } = useWorkspacesQuery(isAuthenticated);
  const createMutation = useCreateWorkspaceMutation();

  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [agencyName, setAgencyName] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [taxRut, setTaxRut] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const workspaces: WorkspaceSummary[] = workspacesData?.workspaces ?? [];
  const resolvedActiveId = activeWorkspaceId ?? workspacesData?.active_workspace_id ?? broker?.id;
  const activeSummary = workspaces.find((w) => w.broker.id === resolvedActiveId) ?? workspaces[0];
  const activeBroker = activeSummary?.broker ?? broker;
  const displayName =
    activeBroker?.agency_name?.trim() || activeBroker?.full_name?.trim() || 'Mi corredora';

  const handleOpenMenu = (event: MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleCloseMenu = () => {
    setAnchorEl(null);
  };

  const handleSwitch = (target: WorkspaceSummary) => {
    handleCloseMenu();
    if (target.broker.id !== resolvedActiveId) {
      switchWorkspace(target.broker.id, target.broker);
      void queryClient.invalidateQueries();
      navigate('/dashboard');
    }
    onSelect?.();
  };

  const handleOpenCreateDialog = () => {
    handleCloseMenu();
    setFormError(null);
    setAgencyName('');
    setWhatsappPhone(activeBroker?.whatsapp_phone ?? '');
    setTaxRut('');
    setRazonSocial('');
    setDialogOpen(true);
  };

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!agencyName.trim()) {
      setFormError('Ingresa el nombre de la corredora o empresa.');
      return;
    }

    try {
      const created = await createMutation.mutateAsync({
        agency_name: agencyName.trim(),
        whatsapp_phone: whatsappPhone.trim(),
        tax_rut: taxRut.trim() || null,
        razon_social: razonSocial.trim() || null,
      });
      switchWorkspace(created.broker.id, created.broker);
      await queryClient.invalidateQueries();
      setDialogOpen(false);
      onSelect?.();
      navigate('/dashboard');
    } catch (error) {
      const msg =
        error instanceof ApiError
          ? error.message
          : 'No pudimos crear la nueva corredora. Intenta nuevamente.';
      setFormError(msg);
    }
  };

  return (
    <>
      <Button
        onClick={handleOpenMenu}
        size="small"
        startIcon={<BusinessOutlinedIcon sx={{ fontSize: 16 }} />}
        endIcon={<KeyboardArrowDownIcon sx={{ fontSize: 16 }} />}
        aria-label="Cambiar corredora o empresa"
        fullWidth={fullWidth}
        sx={{
          color: '#FFFFFF',
          bgcolor: designTokens.onNavySubtle,
          border: `1px solid ${designTokens.navyBorder}`,
          justifyContent: fullWidth ? 'space-between' : 'center',
          px: 1.25,
          py: 0.5,
          maxWidth: fullWidth ? '100%' : 210,
          '&:hover': {
            bgcolor: 'rgba(255, 255, 255, 0.18)',
          },
        }}
      >
        <Box
          component="span"
          sx={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontWeight: 600,
            fontSize: '0.8125rem',
          }}
        >
          {displayName}
        </Box>
      </Button>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleCloseMenu}
        PaperProps={{
          sx: {
            minWidth: 260,
            mt: 1,
          },
        }}
      >
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            TUS CORREDORAS / EMPRESAS
          </Typography>
        </Box>

        {workspaces.length > 0 ? (
          workspaces.map((item) => {
            const isSelected = item.broker.id === resolvedActiveId;
            const itemName = item.broker.agency_name?.trim() || item.broker.full_name;
            return (
              <MenuItem
                key={item.broker.id}
                selected={isSelected}
                onClick={() => handleSwitch(item)}
                sx={{ py: 1 }}
              >
                <ListItemIcon sx={{ minWidth: 28 }}>
                  {isSelected ? (
                    <CheckOutlinedIcon fontSize="small" color="primary" />
                  ) : (
                    <BusinessOutlinedIcon fontSize="small" color="action" />
                  )}
                </ListItemIcon>
                <ListItemText
                  primary={itemName}
                  secondary={`${ROLE_LABELS[item.role]} · ${item.broker.credits_remaining} créditos`}
                  primaryTypographyProps={{
                    variant: 'body2',
                    fontWeight: isSelected ? 700 : 500,
                    noWrap: true,
                  }}
                  secondaryTypographyProps={{
                    variant: 'caption',
                    sx: { fontVariantNumeric: 'tabular-nums' },
                  }}
                />
              </MenuItem>
            );
          })
        ) : (
          <MenuItem disabled>
            <ListItemText primary={displayName} secondary="Perfil activo" />
          </MenuItem>
        )}

        <Divider sx={{ my: 0.5 }} />

        <MenuItem onClick={handleOpenCreateDialog} sx={{ py: 1 }}>
          <ListItemIcon sx={{ minWidth: 28 }}>
            <AddBusinessOutlinedIcon fontSize="small" color="primary" />
          </ListItemIcon>
          <ListItemText
            primary="Crear otra corredora / empresa"
            primaryTypographyProps={{ variant: 'body2', fontWeight: 600, color: 'primary.main' }}
          />
        </MenuItem>
      </Menu>

      <Dialog
        open={dialogOpen}
        onClose={() => !createMutation.isPending && setDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <Box component="form" onSubmit={handleCreateSubmit}>
          <DialogTitle sx={{ pb: 1 }}>Nueva corredora o empresa</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Alert severity="info" sx={{ fontSize: '0.8125rem' }}>
                Cada empresa tiene sus propias propiedades, marca en Fichas, postulantes y plan de
                créditos. Las empresas adicionales parten con{' '}
                <strong>0 créditos</strong> y puedes activarlas con un{' '}
                <strong>Pack Prepago ($19.900)</strong> o plan mensual.
              </Alert>

              {formError ? <Alert severity="error">{formError}</Alert> : null}

              <TextField
                label="Nombre de corredora o empresa"
                placeholder="Ej. Inversiones Providencia SpA"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                required
                autoFocus
                fullWidth
              />

              <TextField
                label="Teléfono WhatsApp de esta empresa"
                placeholder="+56912345678"
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                required
                fullWidth
              />

              <Divider>
                <Chip label="Datos SII (opcional)" size="small" />
              </Divider>

              <TextField
                label="RUT empresa (opcional)"
                placeholder="Ej. 76.123.456-7"
                value={taxRut}
                onChange={(e) => setTaxRut(e.target.value)}
                fullWidth
              />

              <TextField
                label="Razón social (opcional)"
                placeholder="Ej. Inversiones Providencia SpA"
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
                fullWidth
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button
              onClick={() => setDialogOpen(false)}
              disabled={createMutation.isPending}
              color="inherit"
            >
              Cancelar
            </Button>
            <Button type="submit" variant="contained" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creando...' : 'Crear empresa'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </>
  );
}
