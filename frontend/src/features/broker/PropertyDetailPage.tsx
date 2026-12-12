import { useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemText,
  Paper,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import CompareArrowsIcon from '@mui/icons-material/CompareArrows';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { useMissingDocsMessageQuery } from '../../api/applications';
import {
  usePropertyApplicationsQuery,
  usePropertyQuery,
} from '../../api/properties';
import type { ApplicationStatus, ApplicationSummary } from '../../shared/types/domain';
import { formatClp, formatUf } from '../../shared/utils/chile';
import { buildPublicPropertyUrl, copyTextToClipboard } from './whatsapp';

type PipelineTab =
  | 'all'
  | 'prequalifying'
  | 'incomplete_docs'
  | 'ready_for_review'
  | 'sent_to_landlord'
  | 'closed';

const STATUS_COLORS: Record<
  ApplicationStatus,
  'default' | 'warning' | 'success' | 'info' | 'error'
> = {
  prequalifying: 'default',
  incomplete_docs: 'warning',
  ready_for_review: 'success',
  sent_to_landlord: 'info',
  approved: 'success',
  rejected: 'error',
};

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  prequalifying: 'Pre-calificando',
  incomplete_docs: 'Docs Incompletos',
  ready_for_review: 'Listo para Revisar',
  sent_to_landlord: 'Enviado al Propietario',
  approved: 'Aprobado',
  rejected: 'Descartado',
};

const LANDLORD_DECISION_LABELS: Record<string, string> = {
  pending: 'Pendiente propietario',
  approved: 'Aprobado por propietario',
  more_info: 'Pidió más información',
  rejected: 'Propietario pidió otro candidato',
};

function matchesTab(app: ApplicationSummary, tab: PipelineTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'closed') {
    return app.status === 'approved' || app.status === 'rejected';
  }
  return app.status === tab;
}

export function PropertyDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<PipelineTab>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reminderAppId, setReminderAppId] = useState<string | null>(null);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);

  const { data: property, isLoading: propLoading, isError: propError } =
    usePropertyQuery(id);
  const {
    data: appsData,
    isLoading: appsLoading,
    isError: appsError,
  } = usePropertyApplicationsQuery(id);

  const {
    data: missingDocsData,
    isLoading: missingDocsLoading,
    isError: missingDocsError,
  } = useMissingDocsMessageQuery(reminderAppId);

  const applications = appsData?.items ?? [];
  const filteredApps = applications.filter((app) => matchesTab(app, activeTab));

  const toggleSelect = (appId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(appId)) {
        return prev.filter((item) => item !== appId);
      }
      if (prev.length >= 4) {
        setSnackbarMessage('Puedes comparar hasta 4 postulantes a la vez.');
        return prev;
      }
      return [...prev, appId];
    });
  };

  const handleOpenComparison = () => {
    if (selectedIds.length < 2) return;
    navigate(
      `/dashboard/properties/${id}/comparar?ids=${encodeURIComponent(selectedIds.join(','))}`,
    );
  };

  if (propLoading || appsLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (propError || !property) {
    return (
      <Alert severity="error">
        No pudimos encontrar esta propiedad o no tienes permiso para verla.
      </Alert>
    );
  }

  const formattedRent =
    property.rent_currency === 'UF'
      ? formatUf(property.rent_amount, 0)
      : formatClp(property.rent_amount);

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
            {property.title}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {property.comuna} · Arriendo {formattedRent}
            {property.common_expenses_clp > 0
              ? ` + GC ${formatClp(property.common_expenses_clp)}`
              : ''}{' '}
            · Renta mínima {property.rules.income_multiplier}x
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} flexWrap="wrap">
          <Button
            variant="outlined"
            startIcon={<ContentCopyOutlinedIcon />}
            onClick={async () => {
              await copyTextToClipboard(buildPublicPropertyUrl(property.slug));
              setSnackbarMessage('Enlace público copiado al portapapeles.');
            }}
          >
            Copiar enlace público
          </Button>
          <Button
            variant="contained"
            startIcon={<CompareArrowsIcon />}
            disabled={selectedIds.length < 2}
            onClick={handleOpenComparison}
          >
            Comparar ({selectedIds.length})
          </Button>
        </Stack>
      </Stack>

      <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Tabs
          value={activeTab}
          onChange={(_e, val: PipelineTab) => setActiveTab(val)}
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab label={`Todos (${applications.length})`} value="all" />
          <Tab
            label={`Pre-calificando (${applications.filter((a) => a.status === 'prequalifying').length})`}
            value="prequalifying"
          />
          <Tab
            label={`Docs Incompletos (${applications.filter((a) => a.status === 'incomplete_docs').length})`}
            value="incomplete_docs"
          />
          <Tab
            label={`Listo para Revisar (${applications.filter((a) => a.status === 'ready_for_review').length})`}
            value="ready_for_review"
          />
          <Tab
            label={`Enviado al Propietario (${applications.filter((a) => a.status === 'sent_to_landlord').length})`}
            value="sent_to_landlord"
          />
          <Tab
            label={`Aprobado / Descartado (${applications.filter((a) => a.status === 'approved' || a.status === 'rejected').length})`}
            value="closed"
          />
        </Tabs>
      </Box>

      {appsError ? (
        <Alert severity="warning">
          No fue posible cargar la lista de postulantes.
        </Alert>
      ) : filteredApps.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="body1" color="text.secondary">
            No hay postulantes en esta etapa todavía.
          </Typography>
        </Paper>
      ) : (
        <Stack spacing={2}>
          {filteredApps.map((app) => {
            const isSelected = selectedIds.includes(app.id);
            return (
              <Paper key={app.id} variant="outlined" sx={{ p: 2.5 }}>
                <Stack
                  direction={{ xs: 'column', md: 'row' }}
                  spacing={2}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', md: 'center' }}
                >
                  <Stack direction="row" spacing={1.5} alignItems="flex-start">
                    <Checkbox
                      checked={isSelected}
                      onChange={() => toggleSelect(app.id)}
                      inputProps={{
                        'aria-label': `Seleccionar a ${app.primary_name} para comparar`,
                      }}
                    />
                    <Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mb: 0.5 }}>
                        <Typography variant="subtitle1" fontWeight={600}>
                          {app.primary_name}
                        </Typography>
                        <Chip
                          label={STATUS_LABELS[app.status]}
                          color={STATUS_COLORS[app.status]}
                          size="small"
                        />
                        {app.prequal_passed === false ? (
                          <Chip
                            label="No cumple criterios básicos"
                            size="small"
                            color="warning"
                          />
                        ) : null}
                        {app.landlord_decision ? (
                          <Chip
                            label={
                              LANDLORD_DECISION_LABELS[app.landlord_decision] ??
                              app.landlord_decision
                            }
                            size="small"
                          />
                        ) : null}
                      </Stack>

                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        Docs: {app.docs_completed}/{app.docs_required}
                        {app.verified_income_clp !== null
                          ? ` · Renta verificada: ${formatClp(app.verified_income_clp)}`
                          : app.declared_income_clp !== null
                            ? ` · Renta declarada: ${formatClp(app.declared_income_clp)}`
                            : ''}
                        {app.income_ratio !== null
                          ? ` (${app.income_ratio.toFixed(1)}x)`
                          : ''}
                      </Typography>

                      <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap">
                        <Chip
                          label={`OK: ${app.pass_count}`}
                          size="small"
                          color="success"
                          variant="outlined"
                        />
                        {app.amber_count > 0 ? (
                          <Chip
                            label={`Revisar: ${app.amber_count}`}
                            size="small"
                            color="warning"
                            variant="outlined"
                          />
                        ) : null}
                        {app.red_count > 0 ? (
                          <Chip
                            label={`Alertas: ${app.red_count}`}
                            size="small"
                            color="error"
                            variant="outlined"
                          />
                        ) : null}
                      </Stack>
                    </Box>
                  </Stack>

                  <Stack direction="row" spacing={1} flexWrap="wrap">
                    {app.status === 'incomplete_docs' ? (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<WhatsAppIcon />}
                        onClick={() => setReminderAppId(app.id)}
                      >
                        Recordar por WhatsApp
                      </Button>
                    ) : null}
                    <Button
                      size="small"
                      variant="contained"
                      component={RouterLink}
                      to={`/dashboard/applications/${app.id}`}
                    >
                      Revisar carpeta
                    </Button>
                  </Stack>
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}

      <Dialog
        open={Boolean(reminderAppId)}
        onClose={() => setReminderAppId(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Recordatorio de documentos faltantes</DialogTitle>
        <DialogContent>
          {missingDocsLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
              <CircularProgress size={28} />
            </Box>
          ) : missingDocsError || !missingDocsData ? (
            <Alert severity="error">
              No pudimos generar el recordatorio de documentos faltantes.
            </Alert>
          ) : (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Box>
                <Typography variant="subtitle2" gutterBottom>
                  Documentos pendientes:
                </Typography>
                <List dense disablePadding>
                  {missingDocsData.missing_docs.map((doc) => (
                    <ListItem key={doc} disableGutters>
                      <ListItemText primary={`• ${doc}`} />
                    </ListItem>
                  ))}
                </List>
              </Box>
              <TextField
                label="Mensaje para WhatsApp"
                value={missingDocsData.message_text}
                multiline
                minRows={4}
                InputProps={{ readOnly: true }}
                fullWidth
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setReminderAppId(null)}>Cerrar</Button>
          {missingDocsData ? (
            <>
              <Button
                variant="outlined"
                startIcon={<ContentCopyOutlinedIcon />}
                onClick={async () => {
                  await copyTextToClipboard(missingDocsData.message_text);
                  setSnackbarMessage('Recordatorio copiado para WhatsApp');
                }}
              >
                Copiar mensaje
              </Button>
              <Button
                variant="contained"
                component="a"
                href={missingDocsData.whatsapp_url}
                target="_blank"
                rel="noopener noreferrer"
                endIcon={<OpenInNewIcon />}
              >
                Abrir en WhatsApp
              </Button>
            </>
          ) : null}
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
