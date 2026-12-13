import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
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
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AddHomeOutlinedIcon from '@mui/icons-material/AddHomeOutlined';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import FactCheckOutlinedIcon from '@mui/icons-material/FactCheckOutlined';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { useQueryClient } from '@tanstack/react-query';
import { useHealthQuery } from '../../api/health';
import {
  updateProperty,
  usePropertiesQuery,
} from '../../api/properties';
import { useAuth } from '../../app/auth';
import { PropertyRowsSkeleton } from '../../shared/components/PageSkeleton';
import type { Property, PropertyStatus } from '../../shared/types/domain';
import { formatClp, formatUf } from '../../shared/utils/chile';
import { designTokens } from '../../theme';
import {
  buildPublicPropertyUrl,
  buildWhatsAppInviteTemplate,
  copyTextToClipboard,
} from './whatsapp';

type StatusFilter = 'all' | PropertyStatus;

const STATUS_COLORS: Record<
  PropertyStatus,
  'success' | 'warning' | 'info' | 'default'
> = {
  active: 'success',
  paused: 'warning',
  rented: 'info',
  archived: 'default',
};

const STATUS_LABELS: Record<PropertyStatus, string> = {
  active: 'Activa',
  paused: 'Pausada',
  rented: 'Arrendada',
  archived: 'Archivada',
};

function formatPropertyRent(property: Property): string {
  if (property.rent_currency === 'UF') {
    return formatUf(property.rent_amount, 0);
  }
  return formatClp(property.rent_amount);
}

export function DashboardPage() {
  const queryClient = useQueryClient();
  const { broker } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [updatingPropertyId, setUpdatingPropertyId] = useState<string | null>(null);
  const [whatsAppProperty, setWhatsAppProperty] = useState<Property | null>(null);
  const [whatsAppDraft, setWhatsAppDraft] = useState('');
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);

  const { data: healthData, isLoading: healthLoading, isError: healthError } =
    useHealthQuery();
  const { data, isLoading, isError, refetch } = usePropertiesQuery(
    statusFilter === 'all' ? undefined : statusFilter,
  );

  const properties = data?.items ?? [];
  const activeCount = properties.filter((p) => p.status === 'active').length;
  const rentedCount = properties.filter((p) => p.status === 'rented').length;

  const apiStatusLabel = healthLoading
    ? 'Verificando API...'
    : healthError
      ? 'API no disponible'
      : `API: ${healthData?.status ?? 'ok'}`;

  const handleCopyLink = async (property: Property) => {
    const url = buildPublicPropertyUrl(property.slug);
    await copyTextToClipboard(url);
    setSnackbarMessage('Enlace de postulación copiado al portapapeles.');
  };

  const handleOpenWhatsAppModal = (property: Property) => {
    setWhatsAppProperty(property);
    setWhatsAppDraft(buildWhatsAppInviteTemplate(property, broker));
  };

  const handleCopyWhatsAppMessage = async () => {
    await copyTextToClipboard(whatsAppDraft);
    setSnackbarMessage('Mensaje copiado para WhatsApp');
    setWhatsAppProperty(null);
  };

  const handleStatusChange = async (
    propertyId: string,
    nextStatus: PropertyStatus,
  ) => {
    setUpdatingPropertyId(propertyId);
    try {
      await updateProperty(propertyId, { status: nextStatus });
      await queryClient.invalidateQueries({ queryKey: ['properties'] });
      setSnackbarMessage(`Estado actualizado a ${STATUS_LABELS[nextStatus]}.`);
    } catch {
      setSnackbarMessage('No pudimos actualizar el estado de la propiedad.');
    } finally {
      setUpdatingPropertyId(null);
    }
  };

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
      >
        <Box>
          <Typography variant="h5" component="h1" sx={{ mb: 0.5 }}>
            Panel de propiedades en arriendo
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Administra tus enlaces de postulación, filtra postulantes y genera Fichas del Postulante.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Chip
            label={apiStatusLabel}
            size="small"
            color={healthError ? 'warning' : 'success'}
            variant="outlined"
          />
          <Button
            component={RouterLink}
            to="/dashboard/properties/new"
            variant="contained"
            startIcon={<AddHomeOutlinedIcon />}
          >
            Nuevo arriendo
          </Button>
        </Stack>
      </Stack>

      <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', md: 'center' }}
          sx={{
            px: { xs: 1.5, sm: 2.5 },
            borderBottom: `1px solid ${designTokens.border}`,
          }}
        >
          <Tabs
            value={statusFilter}
            onChange={(_e, val: StatusFilter) => setStatusFilter(val)}
            variant="scrollable"
            scrollButtons="auto"
            aria-label="Filtrar propiedades por estado"
          >
            <Tab label="Todas" value="all" />
            <Tab label="Activas" value="active" />
            <Tab label="Pausadas" value="paused" />
            <Tab label="Arrendadas" value="rented" />
            <Tab label="Archivadas" value="archived" />
          </Tabs>

          {!isLoading && !isError && (
            <Stack
              direction="row"
              spacing={2}
              alignItems="center"
              divider={<Divider orientation="vertical" flexItem sx={{ my: 1 }} />}
              sx={{
                py: { xs: 1.25, md: 0 },
                px: { xs: 1, md: 0 },
                borderTop: { xs: `1px solid ${designTokens.border}`, md: 'none' },
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <Typography variant="caption" color="text.secondary">
                En vista: <strong style={{ color: designTokens.navy }}>{properties.length}</strong>
              </Typography>
              {statusFilter === 'all' && (
                <>
                  <Typography variant="caption" color="text.secondary">
                    Activas: <strong style={{ color: designTokens.emeraldDark }}>{activeCount}</strong>
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Arrendadas: <strong style={{ color: designTokens.navy }}>{rentedCount}</strong>
                  </Typography>
                </>
              )}
            </Stack>
          )}
        </Stack>
      </Paper>

      {isLoading ? (
        <PropertyRowsSkeleton count={3} />
      ) : isError ? (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => void refetch()}>
              Reintentar
            </Button>
          }
        >
          No fue posible cargar las propiedades en este momento.
        </Alert>
      ) : properties.length === 0 ? (
        <Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 } }}>
          <Stack spacing={3} alignItems="center" textAlign="center">
            <Box sx={{ maxWidth: 500 }}>
              <Typography variant="h6" sx={{ mb: 0.75 }}>
                {statusFilter === 'all'
                  ? 'Crea tu primer enlace de postulación en 30 segundos'
                  : `No tienes propiedades ${STATUS_LABELS[statusFilter].toLowerCase()}s`}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {statusFilter === 'all'
                  ? 'Comparte un enlace único por WhatsApp o PortalInmobiliario para pre-calificar candidatos, recibir liquidaciones y validar cotizaciones AFP sin perseguir PDFs.'
                  : 'Cambia de pestaña para ver el resto de tus propiedades o publica un nuevo arriendo.'}
              </Typography>
            </Box>

            {statusFilter === 'all' && (
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
                divider={
                  <Divider
                    orientation="vertical"
                    flexItem
                    sx={{ display: { xs: 'none', sm: 'block' } }}
                  />
                }
                sx={{
                  width: '100%',
                  maxWidth: 680,
                  p: 2,
                  borderRadius: 1.5,
                  bgcolor: designTokens.surfaceSubtle,
                  border: `1px solid ${designTokens.border}`,
                  textAlign: 'left',
                }}
              >
                <Stack direction="row" spacing={1.25} sx={{ flex: 1 }}>
                  <LinkOutlinedIcon sx={{ color: 'primary.main', fontSize: 20, mt: 0.25 }} />
                  <Box>
                    <Typography variant="subtitle2">Enlace único</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Define canon, gastos comunes y regla 3x.
                    </Typography>
                  </Box>
                </Stack>
                <Stack direction="row" spacing={1.25} sx={{ flex: 1 }}>
                  <FactCheckOutlinedIcon sx={{ color: 'primary.main', fontSize: 20, mt: 0.25 }} />
                  <Box>
                    <Typography variant="subtitle2">Cruce Liquidación ↔ AFP</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Detecta inconsistencias y documentos faltantes.
                    </Typography>
                  </Box>
                </Stack>
                <Stack direction="row" spacing={1.25} sx={{ flex: 1 }}>
                  <DescriptionOutlinedIcon sx={{ color: 'primary.main', fontSize: 20, mt: 0.25 }} />
                  <Box>
                    <Typography variant="subtitle2">Ficha ejecutiva</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Envía 1 página con tu marca al propietario.
                    </Typography>
                  </Box>
                </Stack>
              </Stack>
            )}

            <Stack direction="row" spacing={1.5}>
              {statusFilter !== 'all' && (
                <Button variant="outlined" onClick={() => setStatusFilter('all')}>
                  Ver todas
                </Button>
              )}
              <Button
                component={RouterLink}
                to="/dashboard/properties/new"
                variant="contained"
                startIcon={<AddHomeOutlinedIcon />}
              >
                Crear propiedad en arriendo
              </Button>
            </Stack>
          </Stack>
        </Paper>
      ) : (
        <Stack spacing={1.5}>
          {properties.map((property) => (
            <Paper
              key={property.id}
              variant="outlined"
              sx={{
                p: { xs: 2, sm: 2.5 },
                transition: 'border-color 160ms cubic-bezier(0.16, 1, 0.3, 1)',
                '&:hover': {
                  borderColor: designTokens.borderStrong,
                },
              }}
            >
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                spacing={2}
                justifyContent="space-between"
                alignItems={{ xs: 'stretch', md: 'center' }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Stack
                    direction="row"
                    spacing={1}
                    alignItems="center"
                    flexWrap="wrap"
                    useFlexGap
                    sx={{ mb: 0.5 }}
                  >
                    <Typography
                      variant="subtitle1"
                      fontWeight={600}
                      component={RouterLink}
                      to={`/dashboard/properties/${property.id}`}
                      sx={{
                        color: 'text.primary',
                        textDecoration: 'none',
                        '&:hover': { color: 'primary.dark', textDecoration: 'underline' },
                      }}
                    >
                      {property.title}
                    </Typography>
                    <Chip
                      label={STATUS_LABELS[property.status]}
                      color={STATUS_COLORS[property.status]}
                      size="small"
                    />
                  </Stack>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ fontVariantNumeric: 'tabular-nums', mb: 0.5 }}
                  >
                    {property.comuna} · Arriendo{' '}
                    <strong style={{ color: designTokens.navy }}>
                      {formatPropertyRent(property)}
                    </strong>
                    {property.common_expenses_clp > 0
                      ? ` + GC ${formatClp(property.common_expenses_clp)}`
                      : ''}{' '}
                    · Renta exigida {property.rules.income_multiplier}x
                  </Typography>

                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontFamily: 'monospace' }}
                  >
                    /p/{property.slug}
                  </Typography>
                </Box>

                <Stack
                  direction="row"
                  spacing={1}
                  flexWrap="wrap"
                  useFlexGap
                  alignItems="center"
                >
                  <TextField
                    select
                    size="small"
                    label="Estado"
                    value={property.status}
                    disabled={updatingPropertyId === property.id}
                    onChange={(e) =>
                      void handleStatusChange(
                        property.id,
                        e.target.value as PropertyStatus,
                      )
                    }
                    sx={{ minWidth: 128 }}
                  >
                    <MenuItem value="active">Activa</MenuItem>
                    <MenuItem value="paused">Pausada</MenuItem>
                    <MenuItem value="rented">Arrendada</MenuItem>
                    <MenuItem value="archived">Archivada</MenuItem>
                  </TextField>

                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<ContentCopyOutlinedIcon />}
                    onClick={() => void handleCopyLink(property)}
                  >
                    Copiar enlace
                  </Button>

                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<WhatsAppIcon />}
                    onClick={() => handleOpenWhatsAppModal(property)}
                  >
                    Copiar mensaje para WhatsApp
                  </Button>

                  <Button
                    size="small"
                    variant="contained"
                    endIcon={<ArrowForwardIcon fontSize="small" />}
                    component={RouterLink}
                    to={`/dashboard/properties/${property.id}`}
                  >
                    Ver postulantes
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}

      <Dialog
        open={Boolean(whatsAppProperty)}
        onClose={() => setWhatsAppProperty(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Mensaje listo para WhatsApp</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Typography variant="body2" color="text.secondary">
              Puedes editar el mensaje antes de copiarlo y pegarlo en PortalInmobiliario o WhatsApp.
            </Typography>
            <TextField
              multiline
              minRows={4}
              value={whatsAppDraft}
              onChange={(e) => setWhatsAppDraft(e.target.value)}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setWhatsAppProperty(null)}>Cancelar</Button>
          <Button
            variant="contained"
            startIcon={<ContentCopyOutlinedIcon />}
            onClick={() => void handleCopyWhatsAppMessage()}
          >
            Copiar mensaje para WhatsApp
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(snackbarMessage)}
        autoHideDuration={3000}
        onClose={() => setSnackbarMessage(null)}
        message={snackbarMessage}
      />
    </Stack>
  );
}
