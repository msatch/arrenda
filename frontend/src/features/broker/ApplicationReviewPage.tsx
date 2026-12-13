import { useEffect, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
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
  Divider,
  FormControlLabel,
  Grid2 as Grid,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PreviewOutlinedIcon from '@mui/icons-material/PreviewOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import ShareOutlinedIcon from '@mui/icons-material/ShareOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import {
  useApplicationDetailQuery,
  usePresignDocumentViewMutation,
  useRunVerificationMutation,
  useUpdateApplicationMutation,
  useUpdateVerificationCheckMutation,
} from '../../api/applications';
import { ApiError } from '../../api/client';
import { useCreateFichaMutation, usePreviewFichaMutation } from '../../api/fichas';
import { SplitWorkspaceSkeleton } from '../../shared/components/PageSkeleton';
import type { FichaPayload } from '../landlord/api';
import type {
  ApplicationStatus,
  CreateFichaResponse,
  Document,
  DocumentUploadStatus,
  VerificationCheck,
  VerificationSeverity,
} from '../../shared/types/domain';
import { formatClp } from '../../shared/utils/chile';
import { designTokens } from '../../theme';
import { copyTextToClipboard } from './whatsapp';

const DOC_TYPE_LABELS: Record<string, string> = {
  cedula: 'Cédula de identidad',
  liquidacion: 'Liquidación de sueldo',
  afp_12m: 'Certificado 12 cotizaciones AFP',
  contrato: 'Contrato de trabajo',
  carpeta_sii: 'Carpeta Tributaria SII',
  f22: 'Formulario 22 (Renta)',
  boletas: 'Boletas de Honorarios',
  f29: 'Formulario 29 (IVA)',
  dicom_cmf: 'Informe Comercial (Dicom / CMF)',
};

const DOC_STATUS_LABELS: Record<DocumentUploadStatus, string> = {
  uploaded: 'Subido',
  processing: 'Validando...',
  valid: 'Verificado',
  rejected_unreadable: 'Rechazado (ilegible)',
  wrong_type: 'Tipo incorrecto',
};

const DOC_STATUS_COLORS: Record<
  DocumentUploadStatus,
  'success' | 'warning' | 'error' | 'default'
> = {
  uploaded: 'success',
  processing: 'default',
  valid: 'success',
  rejected_unreadable: 'warning',
  wrong_type: 'error',
};

const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  prequalifying: 'Pre-calificando',
  incomplete_docs: 'Docs Incompletos',
  ready_for_review: 'Listo para Revisar',
  sent_to_landlord: 'Enviado al Propietario',
  approved: 'Aprobado',
  rejected: 'Descartado',
};

const SEVERITY_CONFIG: Record<
  VerificationSeverity,
  { label: string; color: 'success' | 'warning' | 'error' }
> = {
  pass: { label: 'Coincide', color: 'success' },
  amber: { label: 'Por revisar', color: 'warning' },
  red: { label: 'Diferencia', color: 'error' },
};

export function ApplicationReviewPage() {
  const { id = '' } = useParams<{ id: string }>();

  const { data, isLoading, isError } = useApplicationDetailQuery(id);
  const updateAppMutation = useUpdateApplicationMutation(id);
  const runVerifyMutation = useRunVerificationMutation(id);
  const updateCheckMutation = useUpdateVerificationCheckMutation(id);
  const presignViewMutation = usePresignDocumentViewMutation();
  const createFichaMutation = useCreateFichaMutation(id);
  const previewFichaMutation = usePreviewFichaMutation(id);

  const [selectedDoc, setSelectedDoc] = useState<Document | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [brokerNotes, setBrokerNotes] = useState('');
  const [overrideCheck, setOverrideCheck] = useState<VerificationCheck | null>(null);
  const [overrideNote, setOverrideNote] = useState('');

  const [fichaPreviewOpen, setFichaPreviewOpen] = useState(false);
  const [fichaPreviewData, setFichaPreviewData] = useState<FichaPayload | null>(null);

  const [fichaModalOpen, setFichaModalOpen] = useState(false);
  const [fichaPin, setFichaPin] = useState('');
  const [includeRawDocs, setIncludeRawDocs] = useState(false);
  const [expiresInDays, setExpiresInDays] = useState(14);
  const [createdFicha, setCreatedFicha] = useState<CreateFichaResponse | null>(null);
  const [fichaError, setFichaError] = useState<{
    message: string;
    insufficientCredits: boolean;
  } | null>(null);

  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);

  useEffect(() => {
    if (data?.application.broker_notes !== undefined) {
      setBrokerNotes(data.application.broker_notes ?? '');
    }
  }, [data?.application.broker_notes]);

  const handleSelectDocument = async (doc: Document) => {
    setSelectedDoc(doc);
    setPreviewUrl(null);
    try {
      const res = await presignViewMutation.mutateAsync(doc.id);
      setPreviewUrl(res.view_url);
    } catch {
      setSnackbarMessage('No pudimos obtener la vista previa del documento.');
    }
  };

  const handleStatusChange = async (nextStatus: ApplicationStatus) => {
    try {
      await updateAppMutation.mutateAsync({ status: nextStatus });
      setSnackbarMessage(`Estado actualizado a ${APPLICATION_STATUS_LABELS[nextStatus]}.`);
    } catch {
      setSnackbarMessage('No pudimos actualizar la etapa de la postulación.');
    }
  };

  const handleSaveNotes = async () => {
    try {
      await updateAppMutation.mutateAsync({
        broker_notes: brokerNotes.trim() || null,
      });
      setSnackbarMessage('Recomendación del corredor guardada.');
    } catch {
      setSnackbarMessage('No pudimos guardar el comentario.');
    }
  };

  const handleReverify = async () => {
    try {
      await runVerifyMutation.mutateAsync();
      setSnackbarMessage('Verificación re-ejecutada correctamente.');
    } catch {
      setSnackbarMessage('No pudimos re-ejecutar la verificación en este momento.');
    }
  };

  const handleOpenFichaPreview = async () => {
    setFichaPreviewOpen(true);
    try {
      const payload = await previewFichaMutation.mutateAsync();
      setFichaPreviewData(payload);
    } catch {
      setSnackbarMessage('No pudimos cargar la vista previa de la Ficha.');
    }
  };

  const handleOpenOverride = (check: VerificationCheck) => {
    setOverrideCheck(check);
    setOverrideNote(check.broker_override_note ?? '');
  };

  const handleSubmitOverride = async () => {
    if (!overrideCheck) return;
    try {
      await updateCheckMutation.mutateAsync({
        checkId: overrideCheck.id,
        payload: {
          broker_dismissed: true,
          broker_override_note: overrideNote.trim() || null,
        },
      });
      setOverrideCheck(null);
      setSnackbarMessage('Señal marcada como Revisado / Aclarado.');
    } catch {
      setSnackbarMessage('No pudimos registrar la aclaración. Intenta nuevamente.');
    }
  };

  const handleCreateFicha = async () => {
    setFichaError(null);
    try {
      const res = await createFichaMutation.mutateAsync({
        pin: fichaPin.trim() || null,
        include_raw_docs: includeRawDocs,
        expires_in_days: expiresInDays,
      });
      setCreatedFicha(res);
      setSnackbarMessage('Ficha del Postulante generada.');
    } catch (error) {
      if (error instanceof ApiError) {
        const insufficientCredits =
          error.status === 402 || error.code === 'INSUFFICIENT_CREDITS';
        setFichaError({
          message: error.message,
          insufficientCredits,
        });
      } else {
        setFichaError({
          message: 'No pudimos generar la Ficha del Postulante.',
          insufficientCredits: false,
        });
      }
    }
  };

  if (isLoading) {
    return <SplitWorkspaceSkeleton />;
  }

  if (isError || !data) {
    return (
      <Stack spacing={2}>
        <Alert severity="error">
          No pudimos cargar la carpeta de esta postulación.
        </Alert>
        <Box>
          <Button
            component={RouterLink}
            to="/dashboard"
            variant="outlined"
            startIcon={<ArrowBackIcon />}
          >
            Volver al panel
          </Button>
        </Box>
      </Stack>
    );
  }

  const primaryParticipant =
    data.participants.find((p) => p.role === 'primary') ?? data.participants[0];

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', lg: 'row' }}
        spacing={2}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', lg: 'center' }}
      >
        <Box>
          <Button
            component={RouterLink}
            to={`/dashboard/properties/${data.property.id}`}
            startIcon={<ArrowBackIcon />}
            size="small"
            sx={{ mb: 0.75 }}
          >
            Volver a {data.property.title}
          </Button>
          <Stack
            direction="row"
            spacing={1.25}
            alignItems="center"
            flexWrap="wrap"
            useFlexGap
          >
            <Typography variant="h5" component="h1">
              Revisión de postulante: {primaryParticipant?.full_name ?? 'Sin nombre'}
            </Typography>
            <Chip
              size="small"
              color={
                data.application.status === 'approved' ||
                data.application.status === 'ready_for_review'
                  ? 'success'
                  : data.application.status === 'rejected'
                    ? 'error'
                    : data.application.status === 'incomplete_docs'
                      ? 'warning'
                      : 'default'
              }
              label={
                APPLICATION_STATUS_LABELS[data.application.status] ??
                data.application.status
              }
            />
          </Stack>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.5, fontVariantNumeric: 'tabular-nums' }}
          >
            {data.participants.length} participante(s) · {data.documents.length} documento(s)
            {primaryParticipant?.rut ? ` · RUT ${primaryParticipant.rut}` : ''}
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
            label="Etapa"
            value={data.application.status}
            disabled={updateAppMutation.isPending}
            onChange={(e) => void handleStatusChange(e.target.value as ApplicationStatus)}
            sx={{ minWidth: 185 }}
          >
            <MenuItem value="prequalifying">Pre-calificando</MenuItem>
            <MenuItem value="incomplete_docs">Docs Incompletos</MenuItem>
            <MenuItem value="ready_for_review">Listo para Revisar</MenuItem>
            <MenuItem value="sent_to_landlord">Enviado al Propietario</MenuItem>
            <MenuItem value="approved">Aprobado</MenuItem>
            <MenuItem value="rejected">Descartado</MenuItem>
          </TextField>

          <Button
            variant="outlined"
            startIcon={<PreviewOutlinedIcon />}
            onClick={() => void handleOpenFichaPreview()}
          >
            Vista previa Ficha
          </Button>
          <Button
            variant="outlined"
            startIcon={<RefreshIcon />}
            onClick={() => void handleReverify()}
            disabled={runVerifyMutation.isPending}
          >
            {runVerifyMutation.isPending ? 'Verificando...' : 'Re-ejecutar verificación'}
          </Button>
          <Button
            variant="contained"
            startIcon={<ShareOutlinedIcon />}
            onClick={() => {
              setCreatedFicha(null);
              setFichaError(null);
              setFichaModalOpen(true);
            }}
          >
            Generar Ficha del Postulante
          </Button>
        </Stack>
      </Stack>

      {data.latest_share ? (
        <Alert
          severity="info"
          action={
            <Button
              color="inherit"
              size="small"
              component={RouterLink}
              to={`/ficha/${data.latest_share.share_token}`}
              endIcon={<OpenInNewIcon />}
            >
              Ver Ficha compartida
            </Button>
          }
        >
          Ficha enviada al propietario · Decisión:{' '}
          <strong>
            {data.latest_share.landlord_decision === 'approved'
              ? 'Aprobado'
              : data.latest_share.landlord_decision === 'more_info'
                ? 'Solicitó más información'
                : data.latest_share.landlord_decision === 'rejected'
                  ? 'Pidió otro candidato'
                  : 'Pendiente de respuesta'}
          </strong>
          {data.latest_share.landlord_comment
            ? ` — "${data.latest_share.landlord_comment}"`
            : ''}
        </Alert>
      ) : null}

      <Grid container spacing={3} alignItems="flex-start">
        {/* Left Pane: Uploaded Documents & Presigned Preview (sticky on desktop) */}
        <Grid size={{ xs: 12, md: 5 }}>
          <Paper
            variant="outlined"
            sx={{
              p: 2.5,
              position: { md: 'sticky' },
              top: { md: 82 },
            }}
          >
            <Stack spacing={2}>
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
              >
                <Typography variant="subtitle1" fontWeight={600}>
                  Documentos cargados
                </Typography>
                <Chip
                  size="small"
                  variant="outlined"
                  label={`${data.documents.length}`}
                  sx={{ fontVariantNumeric: 'tabular-nums' }}
                />
              </Stack>

              {data.documents.length === 0 ? (
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 1,
                    bgcolor: designTokens.surfaceSubtle,
                    border: `1px solid ${designTokens.border}`,
                  }}
                >
                  <Typography variant="body2" color="text.secondary">
                    Aún no se han cargado documentos en esta postulación.
                  </Typography>
                </Box>
              ) : (
                <List dense disablePadding>
                  {data.documents.map((doc) => (
                    <ListItemButton
                      key={doc.id}
                      selected={selectedDoc?.id === doc.id}
                      onClick={() => void handleSelectDocument(doc)}
                      sx={{ mb: 0.5, py: 0.9 }}
                    >
                      <DescriptionOutlinedIcon
                        fontSize="small"
                        sx={{ mr: 1.25, color: 'text.secondary', flexShrink: 0 }}
                      />
                      <ListItemText
                        primary={DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type}
                        secondary={doc.mime_type}
                        primaryTypographyProps={{ fontWeight: 600, fontSize: '0.85rem' }}
                        secondaryTypographyProps={{ fontSize: '0.75rem' }}
                      />
                      <Chip
                        size="small"
                        color={DOC_STATUS_COLORS[doc.upload_status] ?? 'default'}
                        variant="outlined"
                        label={DOC_STATUS_LABELS[doc.upload_status] ?? doc.upload_status}
                        sx={{ ml: 1, height: 22, fontSize: '0.7rem' }}
                      />
                    </ListItemButton>
                  ))}
                </List>
              )}

              <Divider />

              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>
                  Vista previa de documento
                </Typography>
                {!selectedDoc ? (
                  <Box
                    sx={{
                      p: 2.5,
                      borderRadius: 1,
                      bgcolor: designTokens.surfaceSubtle,
                      border: `1px dashed ${designTokens.borderStrong}`,
                      textAlign: 'center',
                    }}
                  >
                    <Typography variant="body2" color="text.secondary">
                      Selecciona un documento de la lista para ver el archivo original mediante enlace temporal seguro.
                    </Typography>
                  </Box>
                ) : presignViewMutation.isPending ? (
                  <Skeleton variant="rounded" height={280} />
                ) : previewUrl ? (
                  <Stack spacing={1.5}>
                    {selectedDoc.mime_type.startsWith('image/') ? (
                      <Box
                        component="img"
                        src={previewUrl}
                        alt={DOC_TYPE_LABELS[selectedDoc.doc_type] ?? selectedDoc.doc_type}
                        sx={{
                          maxWidth: '100%',
                          borderRadius: 1,
                          border: `1px solid ${designTokens.border}`,
                        }}
                      />
                    ) : (
                      <Box
                        component="iframe"
                        src={previewUrl}
                        title="Vista previa PDF"
                        sx={{
                          width: '100%',
                          height: 380,
                          border: `1px solid ${designTokens.border}`,
                          borderRadius: 1,
                          bgcolor: designTokens.surfaceSubtle,
                        }}
                      />
                    )}
                    <Button
                      size="small"
                      variant="outlined"
                      component="a"
                      href={previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      endIcon={<OpenInNewIcon fontSize="small" />}
                    >
                      Abrir en pestaña nueva
                    </Button>
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    No se pudo cargar la vista previa.
                  </Typography>
                )}
              </Box>
            </Stack>
          </Paper>
        </Grid>

        {/* Right Pane: Extracted Metrics, Verification Checks & Broker Notes */}
        <Grid size={{ xs: 12, md: 7 }}>
          <Stack spacing={3}>
            {data.summary ? (
              <Paper
                variant="outlined"
                sx={{
                  p: 2.5,
                  bgcolor: designTokens.emeraldSoft,
                  borderColor: designTokens.emeraldBorder,
                }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  sx={{ mb: 1.5 }}
                >
                  <VerifiedOutlinedIcon
                    fontSize="small"
                    sx={{ color: designTokens.emeraldDark }}
                  />
                  <Typography
                    variant="subtitle1"
                    fontWeight={700}
                    sx={{ color: designTokens.emeraldText }}
                  >
                    Resumen financiero verificado
                  </Typography>
                </Stack>
                <Stack
                  direction="row"
                  spacing={{ xs: 2.5, sm: 4 }}
                  flexWrap="wrap"
                  useFlexGap
                  sx={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  <Box>
                    <Typography variant="caption" sx={{ color: designTokens.emeraldText }}>
                      Renta líquida verificada
                    </Typography>
                    <Typography variant="h6" fontWeight={700} color="text.primary">
                      {data.summary.verified_income_clp !== null
                        ? formatClp(data.summary.verified_income_clp)
                        : 'Pendiente'}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" sx={{ color: designTokens.emeraldText }}>
                      Relación renta / arriendo
                    </Typography>
                    <Typography variant="h6" fontWeight={700} color="text.primary">
                      {data.summary.income_ratio !== null
                        ? `${data.summary.income_ratio.toFixed(1)}x`
                        : 'Pendiente'}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" sx={{ color: designTokens.emeraldText }}>
                      Señales automáticas
                    </Typography>
                    <Typography variant="h6" fontWeight={700} color="text.primary">
                      {data.summary.pass_count} OK · {data.summary.amber_count} ámbar ·{' '}
                      {data.summary.red_count} alertas
                    </Typography>
                  </Box>
                </Stack>
              </Paper>
            ) : null}

            <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
              <Box
                sx={{
                  px: 2.5,
                  py: 2,
                  borderBottom: `1px solid ${designTokens.border}`,
                }}
              >
                <Typography variant="subtitle1" fontWeight={600}>
                  Señales de verificación automática
                </Typography>
              </Box>

              {data.verification_checks.length === 0 ? (
                <Box sx={{ p: 2.5 }}>
                  <Typography variant="body2" color="text.secondary">
                    Aún no se han ejecutado validaciones automáticas para esta carpeta.
                  </Typography>
                </Box>
              ) : (
                <Stack divider={<Divider />}>
                  {data.verification_checks.map((check) => {
                    const sev = SEVERITY_CONFIG[check.severity];
                    return (
                      <Box
                        key={check.id}
                        sx={{
                          p: 2.5,
                          bgcolor:
                            !check.broker_dismissed && check.severity === 'red'
                              ? 'rgba(254, 242, 242, 0.45)'
                              : !check.broker_dismissed && check.severity === 'amber'
                                ? 'rgba(255, 251, 235, 0.45)'
                                : 'transparent',
                        }}
                      >
                        <Stack spacing={1}>
                          <Stack
                            direction="row"
                            spacing={1}
                            justifyContent="space-between"
                            alignItems="center"
                            flexWrap="wrap"
                            useFlexGap
                          >
                            <Stack
                              direction="row"
                              spacing={1}
                              alignItems="center"
                              flexWrap="wrap"
                              useFlexGap
                            >
                              <Chip
                                label={sev.label}
                                color={sev.color}
                                size="small"
                              />
                              <Typography variant="subtitle2" fontWeight={600}>
                                {check.title}
                              </Typography>
                              {check.broker_dismissed ? (
                                <Chip
                                  label="Revisado / Aclarado"
                                  size="small"
                                  variant="outlined"
                                />
                              ) : null}
                            </Stack>

                            {check.severity !== 'pass' ? (
                              <Button
                                size="small"
                                variant="outlined"
                                onClick={() => handleOpenOverride(check)}
                              >
                                Marcar como Revisado / Aclarado
                              </Button>
                            ) : null}
                          </Stack>

                          <Typography variant="body2" color="text.secondary">
                            {check.detail}
                          </Typography>

                          {check.broker_override_note ? (
                            <Alert severity="info" sx={{ py: 0.5 }}>
                              Nota del corredor: {check.broker_override_note}
                            </Alert>
                          ) : null}
                        </Stack>
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </Paper>

            <Paper variant="outlined" sx={{ p: 2.5 }}>
              <Stack spacing={2}>
                <Typography variant="subtitle1" fontWeight={600}>
                  Recomendación personal del corredor
                </Typography>
                <TextField
                  label="Comentarios para el propietario"
                  placeholder="Ej. Excelente trato en la visita, busca arriendo a largo plazo."
                  multiline
                  minRows={3}
                  value={brokerNotes}
                  onChange={(e) => setBrokerNotes(e.target.value)}
                  fullWidth
                />
                <Box>
                  <Button
                    variant="outlined"
                    onClick={() => void handleSaveNotes()}
                    disabled={updateAppMutation.isPending}
                  >
                    {updateAppMutation.isPending ? 'Guardando...' : 'Guardar comentario'}
                  </Button>
                </Box>
              </Stack>
            </Paper>
          </Stack>
        </Grid>
      </Grid>

      {/* Executive Ficha Preview Dialog (0 credits consumed) */}
      <Dialog
        open={fichaPreviewOpen}
        onClose={() => setFichaPreviewOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Vista previa — Ficha del Postulante (sin costo de crédito)</DialogTitle>
        <DialogContent dividers>
          {previewFichaMutation.isPending || !fichaPreviewData ? (
            <Stack spacing={2} sx={{ py: 2 }}>
              <Skeleton variant="rounded" height={72} />
              <Stack direction="row" spacing={1}>
                <Skeleton variant="rounded" width={140} height={28} />
                <Skeleton variant="rounded" width={160} height={28} />
              </Stack>
            </Stack>
          ) : (
            <Stack spacing={2}>
              <Box
                sx={{
                  bgcolor: designTokens.navy,
                  color: '#FFFFFF',
                  p: 2.25,
                  borderRadius: 1.5,
                }}
              >
                <Typography variant="subtitle1" fontWeight={700} color="#FFFFFF">
                  {fichaPreviewData.broker.agency_name ?? fichaPreviewData.broker.full_name} ·{' '}
                  {fichaPreviewData.property.title} ({fichaPreviewData.property.comuna})
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: designTokens.onNavyMuted, fontVariantNumeric: 'tabular-nums' }}
                >
                  Postulante: {fichaPreviewData.applicant.full_name} · Renta verificada:{' '}
                  {formatClp(fichaPreviewData.applicant.verified_monthly_income_clp)} (
                  {fichaPreviewData.applicant.rent_to_income_ratio.toFixed(1)}x)
                </Typography>
              </Box>

              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Chip
                  color={fichaPreviewData.applicant.meets_requirements ? 'success' : 'warning'}
                  label={
                    fichaPreviewData.applicant.meets_requirements
                      ? 'Cumple requisitos'
                      : 'Requiere revisión'
                  }
                />
                {fichaPreviewData.applicant.employer_name ? (
                  <Chip
                    variant="outlined"
                    label={`Empleador: ${fichaPreviewData.applicant.employer_name}`}
                  />
                ) : null}
                {fichaPreviewData.applicant.afp_paid_months_12m != null ? (
                  <Chip
                    variant="outlined"
                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                    label={`${fichaPreviewData.applicant.afp_paid_months_12m}/12 AFP pagadas`}
                  />
                ) : null}
              </Stack>

              {fichaPreviewData.broker_notes ? (
                <Alert severity="info">
                  Recomendación del corredor: {fichaPreviewData.broker_notes}
                </Alert>
              ) : null}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFichaPreviewOpen(false)}>Cerrar</Button>
          <Button
            variant="contained"
            startIcon={<ShareOutlinedIcon />}
            onClick={() => {
              setFichaPreviewOpen(false);
              setCreatedFicha(null);
              setFichaError(null);
              setFichaModalOpen(true);
            }}
          >
            Generar enlace para propietario
          </Button>
        </DialogActions>
      </Dialog>

      {/* Override Check Dialog */}
      <Dialog
        open={Boolean(overrideCheck)}
        onClose={() => setOverrideCheck(null)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Marcar señal como Revisado / Aclarado</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Typography variant="body2" color="text.secondary">
              {overrideCheck?.title}: {overrideCheck?.detail}
            </Typography>
            <TextField
              label="Nota de aclaración para el propietario"
              placeholder="Ej. Difiere por bono anual confirmado por RRHH"
              multiline
              minRows={3}
              value={overrideNote}
              onChange={(e) => setOverrideNote(e.target.value)}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOverrideCheck(null)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={() => void handleSubmitOverride()}
            disabled={updateCheckMutation.isPending}
          >
            {updateCheckMutation.isPending ? 'Guardando...' : 'Confirmar aclaración'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Generate Ficha Modal */}
      <Dialog
        open={fichaModalOpen}
        onClose={() => setFichaModalOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Generar Ficha del Postulante</DialogTitle>
        <DialogContent>
          {createdFicha ? (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              <Alert severity="success">
                Ficha lista para enviar al propietario.
              </Alert>
              <TextField
                label="Enlace seguro"
                value={createdFicha.share_url}
                InputProps={{ readOnly: true }}
                fullWidth
              />
              <TextField
                label="Mensaje para WhatsApp"
                value={createdFicha.whatsapp_message}
                multiline
                minRows={3}
                InputProps={{ readOnly: true }}
                fullWidth
              />
            </Stack>
          ) : (
            <Stack spacing={2} sx={{ pt: 0.5 }}>
              {fichaError ? (
                <Alert
                  severity={fichaError.insufficientCredits ? 'warning' : 'error'}
                  action={
                    fichaError.insufficientCredits ? (
                      <Button
                        color="inherit"
                        size="small"
                        component={RouterLink}
                        to="/dashboard/planes"
                      >
                        Ver planes y créditos
                      </Button>
                    ) : undefined
                  }
                >
                  {fichaError.message}
                </Alert>
              ) : null}
              <TextField
                label="PIN de acceso opcional (4 a 6 dígitos)"
                placeholder="Ej. 1234"
                value={fichaPin}
                onChange={(e) => setFichaPin(e.target.value)}
                inputProps={{ inputMode: 'numeric', maxLength: 6 }}
                fullWidth
              />
              <TextField
                label="Vigencia del enlace (días)"
                type="number"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(Number(e.target.value))}
                inputProps={{ min: 1, max: 30 }}
                fullWidth
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={includeRawDocs}
                    onChange={(e) => setIncludeRawDocs(e.target.checked)}
                  />
                }
                label="Permitir al propietario descargar carpeta de respaldos originales"
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFichaModalOpen(false)}>Cerrar</Button>
          {createdFicha ? (
            <>
              <Button
                variant="outlined"
                startIcon={<ContentCopyOutlinedIcon />}
                onClick={async () => {
                  await copyTextToClipboard(createdFicha.share_url);
                  setSnackbarMessage('Enlace de Ficha copiado');
                }}
              >
                Copiar enlace
              </Button>
              <Button
                variant="contained"
                startIcon={<ContentCopyOutlinedIcon />}
                onClick={async () => {
                  await copyTextToClipboard(createdFicha.whatsapp_message);
                  setSnackbarMessage('Mensaje de Ficha copiado para WhatsApp');
                }}
              >
                Copiar mensaje WhatsApp
              </Button>
            </>
          ) : (
            <Button
              variant="contained"
              onClick={() => void handleCreateFicha()}
              disabled={createFichaMutation.isPending}
              startIcon={
                createFichaMutation.isPending ? (
                  <CircularProgress size={16} color="inherit" />
                ) : undefined
              }
            >
              {createFichaMutation.isPending ? 'Generando...' : 'Generar enlace'}
            </Button>
          )}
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
