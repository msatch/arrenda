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
  CircularProgress,
  Divider,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import type { LandlordDecision } from '../../shared/types/domain';
import { ApiError } from '../../api/client';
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
    return (
      <Stack alignItems="center" py={6} spacing={2}>
        <Typography variant="h6" fontWeight={700}>
          Ficha del Postulante
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Ficha: {shareToken}
        </Typography>
        <CircularProgress />
        <Typography variant="body2" color="text.secondary">
          Cargando Ficha del Postulante...
        </Typography>
      </Stack>
    );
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
      <Card variant="outlined">
        <CardContent>
          <Box component="form" onSubmit={handleUnlock} noValidate>
            <Stack spacing={2.5} alignItems="stretch">
              <Stack direction="row" spacing={1} alignItems="center">
                <LockOutlinedIcon />
                <Typography variant="h6" fontWeight={600}>
                  Ficha protegida con PIN
                </Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                Ingresa el código PIN de 4 a 6 dígitos compartido por tu corredor para ver la Ficha
                del Postulante.
              </Typography>

              {pinError && <Alert severity="error">{pinError}</Alert>}

              <TextField
                label="PIN de acceso"
                type="password"
                inputProps={{ inputMode: 'numeric', maxLength: 6 }}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                autoFocus
                fullWidth
              />

              <Button type="submit" variant="contained" disabled={unlocking} fullWidth>
                {unlocking ? 'Verificando PIN...' : 'Desbloquear Ficha'}
              </Button>
            </Stack>
          </Box>
        </CardContent>
      </Card>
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
      {/* Print Action Bar (hidden on print) */}
      <Stack direction="row" justifyContent="space-between" alignItems="center" className="no-print">
        <Typography variant="overline" color="text.secondary">
          Ficha del Postulante
        </Typography>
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
        sx={{ borderColor: '#E2E8F0', borderRadius: 2, overflow: 'hidden', bgcolor: '#FFFFFF' }}
      >
        {/* 1. Deep Navy Executive Broker Branding & Property Header */}
        <Box className="ficha-header-navy" sx={{ px: 3, py: 2.5 }}>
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
                <Avatar sx={{ bgcolor: '#059669', color: '#FFFFFF', fontWeight: 700 }}>
                  {ficha.broker.full_name.slice(0, 1).toUpperCase()}
                </Avatar>
              )}
              <Box>
                <Typography variant="subtitle1" fontWeight={700} color="#FFFFFF">
                  {ficha.broker.agency_name ?? ficha.broker.full_name}
                </Typography>
                <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                  {ficha.broker.full_name} · WhatsApp {ficha.broker.whatsapp_phone}
                </Typography>
              </Box>
            </Stack>

            <Box textAlign={{ xs: 'left', sm: 'right' }}>
              <Typography variant="subtitle2" fontWeight={700} color="#FFFFFF">
                {ficha.property.title}
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: 'rgba(255,255,255,0.8)' }}
                className="ficha-tabular"
              >
                {ficha.property.comuna} · Arriendo{' '}
                {formatRent(ficha.property.rent_amount, ficha.property.rent_currency)}
                {ficha.property.common_expenses_clp > 0
                  ? ` + GC ${formatClp(ficha.property.common_expenses_clp)}`
                  : ''}
              </Typography>
            </Box>
          </Stack>
        </Box>

        <CardContent sx={{ p: 3 }}>
          <Stack spacing={2.5}>
            {/* 2. High-Contrast Executive Verdict Banner */}
            <Box
              sx={{
                p: 2,
                borderRadius: 2,
                border: '1px solid',
                borderColor: ficha.applicant.meets_requirements ? '#A7F3D0' : '#FDE68A',
                bgcolor: ficha.applicant.meets_requirements ? '#ECFDF5' : '#FFFBEB',
              }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1.5}
              >
                <Box>
                  <Typography variant="h6" fontWeight={700} color="#0F172A">
                    {ficha.applicant.full_name}
                  </Typography>
                  <Typography variant="body2" color="#334155">
                    {getEmploymentLabel(ficha.applicant.employment_type)}
                  </Typography>
                </Box>

                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Chip
                    color={ficha.applicant.meets_requirements ? 'success' : 'warning'}
                    label={
                      ficha.applicant.meets_requirements ? 'Cumple requisitos' : 'Requiere revisión'
                    }
                    sx={{ fontWeight: 700 }}
                  />
                  <Chip
                    variant="outlined"
                    className="ficha-tabular"
                    sx={{ bgcolor: '#FFFFFF', borderColor: '#E2E8F0', fontWeight: 600 }}
                    label={`Renta verificada: ${formatClp(ficha.applicant.verified_monthly_income_clp)}`}
                  />
                  <Chip
                    variant="outlined"
                    className="ficha-tabular"
                    sx={{
                      bgcolor: '#0F172A',
                      color: '#FFFFFF',
                      borderColor: '#0F172A',
                      fontWeight: 700,
                    }}
                    label={`Ratio: ${ficha.applicant.rent_to_income_ratio.toFixed(1)}x`}
                  />
                </Stack>
              </Stack>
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
                    {ficha.income_trend.map((row) => (
                      <TableRow key={row.period_ym}>
                        <TableCell className="ficha-tabular">{row.period_ym}</TableCell>
                        <TableCell align="right" className="ficha-tabular">
                          {formatClp(row.net_salary_clp)}
                        </TableCell>
                        <TableCell align="right" className="ficha-tabular">
                          {row.base_salary_clp != null ? formatClp(row.base_salary_clp) : '—'}
                        </TableCell>
                        <TableCell align="right" className="ficha-tabular">
                          {row.variable_bonus_clp != null ? formatClp(row.variable_bonus_clp) : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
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
              <Box>
                <Typography variant="subtitle2" fontWeight={700} mb={0.5}>
                  Informe Comercial (Dicom / CMF)
                </Typography>
                <Typography variant="body2" className="ficha-tabular">
                  {ficha.commercial_summary.status_label}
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
              <Typography variant="subtitle2" fontWeight={700} mb={1}>
                Señales de verificación objetiva
              </Typography>
              <Stack spacing={1}>
                {ficha.verification_checks.map((check) => {
                  const icon =
                    check.severity === 'pass' ? (
                      <CheckCircleOutlineIcon color="success" fontSize="small" />
                    ) : check.severity === 'amber' ? (
                      <WarningAmberOutlinedIcon color="warning" fontSize="small" />
                    ) : (
                      <ErrorOutlineIcon color="error" fontSize="small" />
                    );

                  return (
                    <Stack key={check.id} direction="row" spacing={1} alignItems="flex-start">
                      <Box mt={0.25}>{icon}</Box>
                      <Box>
                        <Typography variant="body2" fontWeight={600}>
                          {check.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block">
                          {check.detail}
                        </Typography>
                        {check.broker_dismissed && (
                          <Typography variant="caption" color="text.secondary" display="block">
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

            {/* Broker Notes & Recommendation */}
            {ficha.broker_notes && (
              <Alert severity="info" variant="outlined">
                <Typography variant="caption" fontWeight={700} display="block">
                  Nota y recomendación del corredor
                </Typography>
                <Typography variant="body2">{ficha.broker_notes}</Typography>
              </Alert>
            )}

            {/* 5. Subtle Growth Footer */}
            {showGrowthFooter && (
              <Typography variant="caption" color="text.secondary" textAlign="center" pt={1}>
                Evaluación verificada con Arrendatario Express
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
                  <FolderOpenOutlinedIcon fontSize="small" />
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
                    <Link
                      key={file.display_name}
                      href={file.download_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      underline="hover"
                      variant="body2"
                    >
                      {file.display_name}
                    </Link>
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
            <Typography variant="subtitle1" fontWeight={700}>
              Decisión del propietario
            </Typography>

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
