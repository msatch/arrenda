import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import { PublicCardSkeleton } from '../../shared/components/PageSkeleton';
import type { LandlordDecision } from '../../shared/types/domain';
import { ApiError } from '../../api/client';
import { designTokens } from '../../theme';
import { formatClp, formatRent, getEmploymentLabel } from '../applicant/chileanDocs';
import {
  getFichaBundle,
  getPublicFicha,
  submitLandlordDecision,
  unlockPublicFicha,
  type FichaBundleFile,
  type FichaPayload,
} from './api';
import './fichaPrint.css';

export function FichaViewPage() {
  const { shareToken = '' } = useParams();

  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pinRequired, setPinRequired] = useState(false);
  const [ficha, setFicha] = useState<FichaPayload | null>(null);
  const [viewToken, setViewToken] = useState<string | null>(null);

  // PIN gate state
  const [pin, setPin] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  // Bundle state
  const [bundleFiles, setBundleFiles] = useState<FichaBundleFile[] | null>(null);
  const [loadingBundle, setLoadingBundle] = useState(false);
  const [bundleError, setBundleError] = useState<string | null>(null);

  // Decision state
  const [comment, setComment] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setExpired(false);
    setLoadError(null);

    getPublicFicha(shareToken)
      .then((res) => {
        if (!active) return;
        if (res.expired) {
          setExpired(true);
        } else if (res.pin_required) {
          setPinRequired(true);
        } else if (res.ficha) {
          setFicha(res.ficha);
        } else {
          setLoadError('No se pudo cargar la Ficha del Postulante.');
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 410) {
          setExpired(true);
        } else {
          setLoadError('No se pudo cargar la Ficha del Postulante. Verifica el enlace.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [shareToken]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);

    if (!/^\d{4,6}$/.test(pin.trim())) {
      setPinError('Ingresa un PIN numérico de 4 a 6 dígitos.');
      return;
    }

    setUnlocking(true);
    try {
      const res = await unlockPublicFicha(shareToken, pin.trim());
      setFicha(res.ficha);
      setViewToken(res.view_token ?? null);
      setPinRequired(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setPinError('Demasiados intentos. Por favor espera unos minutos antes de reintentar.');
      } else if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setPinError('PIN incorrecto. Verifica el código con tu corredor.');
      } else {
        setPinError('No se pudo validar el PIN. Intenta nuevamente.');
      }
    } finally {
      setUnlocking(false);
    }
  };

  const handleLoadBundle = async () => {
    setLoadingBundle(true);
    setBundleError(null);
    try {
      const res = await getFichaBundle(shareToken, viewToken);
      setBundleFiles(res.files);
    } catch {
      setBundleError('No se pudo cargar la carpeta de respaldo.');
    } finally {
      setLoadingBundle(false);
    }
  };

  const handleDecision = async (decision: Exclude<LandlordDecision, 'pending'>) => {
    if (!ficha) return;
    setSubmittingDecision(true);
    setDecisionError(null);

    try {
      const res = await submitLandlordDecision(
        shareToken,
        {
          landlord_decision: decision,
          landlord_comment: comment.trim() || null,
        },
        viewToken,
      );
      setFicha({
        ...ficha,
        landlord_decision: res.landlord_decision,
        landlord_comment: res.landlord_comment,
        decided_at: res.decided_at,
      });
    } catch {
      setDecisionError('No pudimos registrar tu decisión. Intenta nuevamente.');
    } finally {
      setSubmittingDecision(false);
    }
  };

  if (loading) {
    return <PublicCardSkeleton rows={4} />;
  }

  if (expired) {
    return (
      <Alert severity="warning" variant="outlined">
        Este enlace ha expirado. Solicita uno nuevo a tu corredor.
      </Alert>
    );
  }

  if (loadError) {
    return (
      <Alert severity="error" variant="outlined">
        {loadError}
      </Alert>
    );
  }

  if (pinRequired && !ficha) {
    return (
      <Box sx={{ maxWidth: 440, mx: 'auto', width: '100%', py: 2 }}>
        <Card variant="outlined" sx={{ overflow: 'hidden' }}>
          <Box sx={{ bgcolor: designTokens.navy, color: '#FFFFFF', px: 3, py: 2 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <LockOutlinedIcon sx={{ fontSize: 19, color: designTokens.onNavyMuted }} />
              <Typography variant="h6" fontWeight={700} color="#FFFFFF">
                Ficha protegida con PIN
              </Typography>
            </Stack>
          </Box>
          <CardContent sx={{ p: 3 }}>
            <Box component="form" onSubmit={handleUnlock} noValidate>
              <Stack spacing={2.5} alignItems="stretch">
                <Typography variant="body2" color="text.secondary">
                  Ingresa el código PIN de 4 a 6 dígitos compartido por tu corredor para ver la Ficha
                  del Postulante.
                </Typography>

                {pinError && <Alert severity="error">{pinError}</Alert>}

                <TextField
                  label="PIN de acceso"
                  type="password"
                  autoComplete="one-time-code"
                  inputProps={{ inputMode: 'numeric', maxLength: 6 }}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  autoFocus
                  fullWidth
                />

                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={unlocking}
                  fullWidth
                >
                  {unlocking ? 'Verificando PIN...' : 'Desbloquear Ficha'}
                </Button>
              </Stack>
            </Box>
          </CardContent>
        </Card>
      </Box>
    );
  }

  if (!ficha) {
    return null;
  }

  const showGrowthFooter = ficha.broker.plan_tier !== 'pro';
  const decisionLabelMap: Record<Exclude<LandlordDecision, 'pending'>, string> = {
    approved: 'Postulante aprobado',
    more_info: 'Más información solicitada',
    rejected: 'Se solicitó ver otro candidato',
  };

  return (
    <Stack spacing={2.5}>
      {/* Print Action Bar (hidden on print; no uppercase eyebrow) */}
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        spacing={1}
        className="no-print"
      >
        <Stack direction="row" spacing={0.75} alignItems="center">
          <LockOutlinedIcon sx={{ fontSize: 15, color: 'text.secondary' }} />
          <Typography variant="caption" color="text.secondary">
            Vista ejecutiva confidencial para propietario
          </Typography>
        </Stack>
        <Button
          size="small"
          variant="outlined"
          startIcon={<PrintOutlinedIcon />}
          onClick={() => window.print()}
        >
          Imprimir / Guardar PDF
        </Button>
      </Stack>

      {/* Main 1-Page Executive Sheet */}
      <Card
        variant="outlined"
        className="ficha-sheet"
        sx={{ overflow: 'hidden', bgcolor: designTokens.surfaceWhite }}
      >
        {/* 1. Broker-First Branding Header (Umbral.pdf p.4: La marca principal) */}
        <Box
          sx={{
            px: { xs: 2.5, sm: 3.5 },
            py: 2.5,
            borderBottom: `1px solid ${designTokens.border}`,
          }}
        >
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
          >
            <Stack direction="row" spacing={1.5} alignItems="center">
              {ficha.broker.logo_url ? (
                <Avatar
                  src={ficha.broker.logo_url}
                  alt={ficha.broker.agency_name ?? ficha.broker.full_name}
                />
              ) : (
                <Avatar
                  sx={{
                    bgcolor: designTokens.navy,
                    color: '#FFFFFF',
                    fontWeight: 700,
                  }}
                >
                  {ficha.broker.full_name.slice(0, 1).toUpperCase()}
                </Avatar>
              )}
              <Box>
                <Typography variant="subtitle1" fontWeight={700} color="text.primary">
                  {ficha.broker.agency_name ?? ficha.broker.full_name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {ficha.broker.full_name} · WhatsApp {ficha.broker.whatsapp_phone}
                </Typography>
              </Box>
            </Stack>

            <Box textAlign={{ xs: 'left', sm: 'right' }}>
              <Typography variant="h6" component="h1" fontWeight={700} color="text.primary">
                Ficha del postulante
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {ficha.property.title}, {ficha.property.comuna}
              </Typography>
            </Box>
          </Stack>
        </Box>

        <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
          <Stack spacing={2.5}>
            {/* 2. Applicant Identity & Right-Aligned Financial Context (Umbral.pdf p.4) */}
            <Box>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1.25}
                mb={2}
              >
                <Box>
                  <Typography variant="h6" fontWeight={700} color="text.primary">
                    {ficha.applicant.full_name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {getEmploymentLabel(ficha.applicant.employment_type)}
                  </Typography>
                </Box>

                <Chip
                  color={ficha.applicant.meets_requirements ? 'success' : 'warning'}
                  label={
                    ficha.applicant.meets_requirements ? 'Cumple requisitos' : 'Requiere revisión'
                  }
                  sx={{ fontWeight: 700 }}
                />
              </Stack>

              <TableContainer
                sx={{
                  borderTop: `1px solid ${designTokens.border}`,
                  borderBottom: `1px solid ${designTokens.border}`,
                }}
              >
                <Table size="small" aria-label="Resumen financiero del postulante">
                  <TableBody>
                    <TableRow>
                      <TableCell sx={{ pl: 0, color: 'text.secondary' }}>
                        Arriendo mensual
                      </TableCell>
                      <TableCell
                        align="right"
                        className="umbral-amount"
                        sx={{ pr: 0, fontWeight: 600, color: 'text.primary' }}
                      >
                        {formatRent(ficha.property.rent_amount, ficha.property.rent_currency)}
                      </TableCell>
                    </TableRow>
                    {ficha.property.common_expenses_clp > 0 && (
                      <TableRow>
                        <TableCell sx={{ pl: 0, color: 'text.secondary' }}>
                          Gastos comunes
                        </TableCell>
                        <TableCell
                          align="right"
                          className="umbral-amount"
                          sx={{ pr: 0, fontWeight: 600, color: 'text.primary' }}
                        >
                          {formatClp(ficha.property.common_expenses_clp)}
                        </TableCell>
                      </TableRow>
                    )}
                    <TableRow>
                      <TableCell sx={{ pl: 0, color: 'text.secondary' }}>
                        Renta líquida mensual
                      </TableCell>
                      <TableCell
                        align="right"
                        className="umbral-amount"
                        sx={{ pr: 0, fontWeight: 600, color: 'text.primary' }}
                      >
                        {formatClp(ficha.applicant.verified_monthly_income_clp)}
                      </TableCell>
                    </TableRow>
                    <TableRow sx={{ '& td': { borderBottom: 'none' } }}>
                      <TableCell sx={{ pl: 0, color: 'text.secondary' }}>
                        Renta líquida / arriendo
                      </TableCell>
                      <TableCell
                        align="right"
                        className="umbral-amount"
                        sx={{ pr: 0, fontWeight: 700, color: 'text.primary' }}
                      >
                        {`${ficha.applicant.rent_to_income_ratio.toFixed(1).replace('.', ',')} veces`}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {/* 3. Financial & Stability Breakdown */}
            <Box>
              <Typography variant="subtitle2" fontWeight={700} mb={1}>
                Estabilidad laboral y financiera
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={1.5}>
                {ficha.applicant.employer_name && (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={`Empleador: ${ficha.applicant.employer_name}`}
                  />
                )}
                {ficha.applicant.tenure_months != null && (
                  <Chip
                    size="small"
                    variant="outlined"
                    className="ficha-tabular"
                    label={`Antigüedad: ${ficha.applicant.tenure_months} meses`}
                  />
                )}
                {ficha.applicant.afp_paid_months_12m != null && (
                  <Chip
                    size="small"
                    color={ficha.applicant.afp_paid_months_12m >= 12 ? 'success' : 'warning'}
                    className="ficha-tabular"
                    label={`${ficha.applicant.afp_paid_months_12m}/12 cotizaciones AFP pagadas`}
                  />
                )}
              </Stack>

              {ficha.income_trend.length > 0 && (
                <TableContainer
                  sx={{
                    border: `1px solid ${designTokens.border}`,
                    borderRadius: 1,
                    overflowX: 'auto',
                  }}
                >
                  <Table size="small" aria-label="Tendencia de ingresos mensuales">
                    <TableHead>
                      <TableRow>
                        <TableCell>Periodo</TableCell>
                        <TableCell align="right">Renta líquida</TableCell>
                        <TableCell align="right">Sueldo base</TableCell>
                        <TableCell align="right">Variable</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {ficha.income_trend.map((row, idx) => {
                        const isLast = idx === ficha.income_trend.length - 1;
                        return (
                          <TableRow
                            key={row.period_ym}
                            sx={isLast ? { '& td': { borderBottom: 'none' } } : undefined}
                          >
                            <TableCell className="ficha-tabular" sx={{ fontWeight: 500 }}>
                              {row.period_ym}
                            </TableCell>
                            <TableCell
                              align="right"
                              className="ficha-tabular"
                              sx={{ fontWeight: 600 }}
                            >
                              {formatClp(row.net_salary_clp)}
                            </TableCell>
                            <TableCell align="right" className="ficha-tabular">
                              {row.base_salary_clp != null ? formatClp(row.base_salary_clp) : '—'}
                            </TableCell>
                            <TableCell align="right" className="ficha-tabular">
                              {row.variable_bonus_clp != null
                                ? formatClp(row.variable_bonus_clp)
                                : '—'}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>

            {/* Co-applicant / Aval Summary */}
            {ficha.co_participants.length > 0 && (
              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={1}>
                  Co-postulante / Aval
                </Typography>
                <Stack spacing={1}>
                  {ficha.co_participants.map((cp) => (
                    <Alert key={`${cp.role}-${cp.full_name}`} severity="info" variant="outlined">
                      <Typography variant="body2" fontWeight={600}>
                        {cp.role === 'aval' ? 'Aval' : 'Co-postulante (Complemento de renta)'}:{' '}
                        {cp.full_name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" className="ficha-tabular">
                        {getEmploymentLabel(cp.employment_type)}
                        {cp.verified_income_clp != null
                          ? ` · Renta verificada: ${formatClp(cp.verified_income_clp)}`
                          : ''}
                        {cp.summary_note ? ` · ${cp.summary_note}` : ''}
                      </Typography>
                    </Alert>
                  ))}
                </Stack>
              </Box>
            )}

            {/* Commercial Report Summary */}
            {ficha.commercial_summary && (
              <Box
                sx={{
                  p: 1.75,
                  borderRadius: 1,
                  bgcolor: designTokens.surfaceSubtle,
                  border: `1px solid ${designTokens.border}`,
                }}
              >
                <Typography variant="subtitle2" fontWeight={700} mb={0.25}>
                  Informe Comercial (Dicom / CMF)
                </Typography>
                <Typography variant="body2" className="ficha-tabular" color="text.secondary">
                  <strong style={{ color: designTokens.navy }}>
                    {ficha.commercial_summary.status_label}
                  </strong>
                  {ficha.commercial_summary.total_overdue_clp > 0
                    ? ` · Morosidad total: ${formatClp(ficha.commercial_summary.total_overdue_clp)}`
                    : ''}
                  {ficha.commercial_summary.report_date
                    ? ` · Fecha informe: ${ficha.commercial_summary.report_date}`
                    : ''}
                </Typography>
              </Box>
            )}

            <Divider />

            {/* 4. Objective Verification Checklist */}
            <Box>
              <Typography variant="subtitle2" fontWeight={700} mb={1.25}>
                Revisión de antecedentes
              </Typography>
              <Stack spacing={1.25}>
                {ficha.verification_checks.map((check) => {
                  const icon =
                    check.severity === 'pass' ? (
                      <CheckCircleOutlineIcon color="success" fontSize="small" />
                    ) : check.severity === 'amber' ? (
                      <WarningAmberOutlinedIcon color="warning" fontSize="small" />
                    ) : (
                      <ErrorOutlineIcon color="error" fontSize="small" />
                    );
                  const statusLabel =
                    check.severity === 'pass'
                      ? 'Coincide'
                      : check.severity === 'amber'
                        ? 'Por revisar'
                        : 'Diferencia';
                  const statusColor =
                    check.severity === 'pass'
                      ? designTokens.match
                      : check.severity === 'amber'
                        ? designTokens.review
                        : designTokens.difference;

                  return (
                    <Stack key={check.id} direction="row" spacing={1.25} alignItems="flex-start">
                      <Box mt={0.2}>{icon}</Box>
                      <Box>
                        <Stack direction="row" spacing={1} alignItems="baseline" flexWrap="wrap">
                          <Typography
                            variant="caption"
                            sx={{ color: statusColor, fontWeight: 700 }}
                          >
                            {statusLabel}
                          </Typography>
                          <Typography variant="body2" fontWeight={600}>
                            {check.title}
                          </Typography>
                        </Stack>
                        <Typography variant="caption" color="text.secondary" display="block">
                          {check.detail}
                        </Typography>
                        {check.broker_dismissed && (
                          <Typography
                            variant="caption"
                            sx={{ color: designTokens.infoText, fontWeight: 500 }}
                            display="block"
                          >
                            Aclarado por el corredor
                            {check.broker_override_note ? `: ${check.broker_override_note}` : ''}
                          </Typography>
                        )}
                      </Box>
                    </Stack>
                  );
                })}
              </Stack>
            </Box>

            {/* Broker Notes & Observations (separated from verified facts) */}
            {ficha.broker_notes && (
              <Box
                sx={{
                  pt: 2,
                  borderTop: `1px solid ${designTokens.border}`,
                }}
              >
                <Typography variant="subtitle2" fontWeight={700} gutterBottom>
                  Nota de la corredora
                </Typography>
                <Typography variant="body2" color="text.primary">
                  {ficha.broker_notes}
                </Typography>
              </Box>
            )}

            {/* 5. Subtle Growth Footer (omitted on Pro white-label plan) */}
            {showGrowthFooter && (
              <Typography variant="caption" color="text.secondary" pt={0.5}>
                Ficha preparada con Umbral
              </Typography>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* Optional Supporting Document Folder (hidden on print) */}
      {ficha.include_raw_docs && (
        <Card variant="outlined" className="no-print">
          <CardContent>
            <Stack spacing={1.5}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Stack direction="row" spacing={1} alignItems="center">
                  <FolderOpenOutlinedIcon fontSize="small" color="primary" />
                  <Typography variant="subtitle2" fontWeight={600}>
                    Carpeta de documentos de respaldo
                  </Typography>
                </Stack>
                {!bundleFiles && (
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={loadingBundle}
                    onClick={() => void handleLoadBundle()}
                  >
                    {loadingBundle ? 'Cargando...' : 'Ver documentos'}
                  </Button>
                )}
              </Stack>

              {bundleError && <Alert severity="error">{bundleError}</Alert>}

              {bundleFiles && (
                <Stack spacing={0.75}>
                  {bundleFiles.map((file) => (
                    <Box
                      key={file.display_name}
                      sx={{
                        px: 1.5,
                        py: 1,
                        borderRadius: 1,
                        border: `1px solid ${designTokens.border}`,
                        bgcolor: designTokens.surfaceSubtle,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1,
                      }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
                        <DescriptionOutlinedIcon
                          fontSize="small"
                          sx={{ color: 'text.secondary', flexShrink: 0 }}
                        />
                        <Link
                          href={file.download_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          underline="hover"
                          variant="body2"
                          sx={{ color: 'text.primary' }}
                        >
                          {file.display_name}
                        </Link>
                      </Stack>
                      <OpenInNewIcon sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }} />
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>
          </CardContent>
        </Card>
      )}

      {/* 1-Click Landlord Decision (hidden on print) */}
      <Card variant="outlined" className="no-print">
        <CardContent>
          <Stack spacing={2}>
            <Box>
              <Typography variant="subtitle1" fontWeight={700}>
                Decisión del propietario
              </Typography>
              <Typography variant="caption" color="text.secondary">
                La ficha presenta antecedentes. El propietario decide.
              </Typography>
            </Box>

            {ficha.landlord_decision !== 'pending' ? (
              <Alert
                severity={
                  ficha.landlord_decision === 'approved'
                    ? 'success'
                    : ficha.landlord_decision === 'more_info'
                      ? 'info'
                      : 'warning'
                }
              >
                <Typography variant="body2" fontWeight={600}>
                  {decisionLabelMap[ficha.landlord_decision]}
                </Typography>
                {ficha.landlord_comment && (
                  <Typography variant="caption" display="block">
                    Comentario: {ficha.landlord_comment}
                  </Typography>
                )}
              </Alert>
            ) : (
              <>
                {decisionError && <Alert severity="error">{decisionError}</Alert>}

                <TextField
                  label="Comentario opcional para el corredor"
                  placeholder="Ej: Podemos agendar firma de contrato esta semana"
                  multiline
                  minRows={2}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  fullWidth
                />

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                  <Button
                    variant="contained"
                    color="success"
                    disabled={submittingDecision}
                    onClick={() => void handleDecision('approved')}
                    fullWidth
                  >
                    Aprobar Postulante
                  </Button>
                  <Button
                    variant="outlined"
                    disabled={submittingDecision}
                    onClick={() => void handleDecision('more_info')}
                    fullWidth
                  >
                    Solicitar más información
                  </Button>
                  <Button
                    variant="outlined"
                    color="error"
                    disabled={submittingDecision}
                    onClick={() => void handleDecision('rejected')}
                    fullWidth
                  >
                    Ver otro candidato
                  </Button>
                </Stack>
              </>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
