import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid2 as Grid,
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
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { useHealthQuery } from '../../api/health';
import {
  updateProperty,
  usePropertiesQuery,
} from '../../api/properties';
import { useQueryClient } from '@tanstack/react-query';
import type { Property, PropertyStatus } from '../../shared/types/domain';
import { formatClp, formatUf } from '../../shared/utils/chile';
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
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [whatsAppProperty, setWhatsAppProperty] = useState<Property | null>(null);
  const [whatsAppDraft, setWhatsAppDraft] = useState('');
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);

  const { data: healthData, isLoading: healthLoading, isError: healthError } =
    useHealthQuery();
  const { data, isLoading, isError } = usePropertiesQuery(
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
    setWhatsAppDraft(buildWhatsAppInviteTemplate(property));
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
    await updateProperty(propertyId, { status: nextStatus });
    await queryClient.invalidateQueries({ queryKey: ['properties'] });
    setSnackbarMessage(`Estado actualizado a ${STATUS_LABELS[nextStatus]}.`);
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
          <Typography variant="h5" component="h1">
            Panel de propiedades en arriendo
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Administra tus enlaces de postulación, filtra postulantes y genera Fichas del Postulante.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip
            label={apiStatusLabel}
            size="small"
            color={healthError ? 'warning' : 'default'}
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

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="caption" color="text.secondary">
              Propiedades listadas
            </Typography>
            <Typography variant="h5" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {properties.length}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="caption" color="text.secondary">
              Enlaces activos
            </Typography>
            <Typography variant="h5" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {activeCount}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="caption" color="text.secondary">
              Arrendadas
            </Typography>
            <Typography variant="h5" sx={{ fontVariantNumeric: 'tabular-nums' }}>
              {rentedCount}
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Tabs
          value={statusFilter}
          onChange={(_e, val: StatusFilter) => setStatusFilter(val)}
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab label="Todas" value="all" />
          <Tab label="Activas" value="active" />
          <Tab label="Pausadas" value="paused" />
          <Tab label="Arrendadas" value="rented" />
          <Tab label="Archivadas" value="archived" />
        </Tabs>
      </Box>

      {isLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : isError ? (
        <Alert severity="warning">
          No fue posible cargar las propiedades en este momento.
        </Alert>
      ) : properties.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
          <Stack spacing={2} alignItems="center">
            <Typography variant="h6">
              Aún no tienes propiedades en esta vista
            </Typography>
            <Typography variant="body2" color="text.secondary" maxWidth={480}>
              Crea tu primer enlace de arriendo en 30 segundos para recibir liquidaciones de sueldo, cotizaciones AFP y pre-calificar postulantes automáticamente.
            </Typography>
            <Button
              component={RouterLink}
              to="/dashboard/properties/new"
              variant="contained"
            >
              Crear propiedad en arriendo
            </Button>
          </Stack>
        </Paper>
      ) : (
        <Stack spacing={2}>
          {properties.map((property) => (
            <Paper key={property.id} variant="outlined" sx={{ p: 2.5 }}>
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                spacing={2}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', md: 'center' }}
              >
                <Box>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 0.5 }}>
                    <Typography variant="subtitle1" fontWeight={600}>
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
                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {property.comuna} · Arriendo {formatPropertyRent(property)}
                    {property.common_expenses_clp > 0
                      ? ` + GC ${formatClp(property.common_expenses_clp)}`
                      : ''}{' '}
                    · Renta {property.rules.income_multiplier}x
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Enlace público: /p/{property.slug}
                  </Typography>
                </Box>

                <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center">
                  <TextField
                    select
                    size="small"
                    label="Estado"
                    value={property.status}
                    onChange={(e) =>
                      void handleStatusChange(
                        property.id,
                        e.target.value as PropertyStatus,
                      )
                    }
                    sx={{ minWidth: 130 }}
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
          <Stack spacing={2} sx={{ pt: 1 }}>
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
