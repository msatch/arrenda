import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ArrowOutwardIcon from '@mui/icons-material/ArrowOutward';
import { useCompareCandidatesQuery } from '../../api/properties';
import type { ApplicationStatus } from '../../shared/types/domain';
import { formatClp } from '../../shared/utils/chile';
import { designTokens } from '../../theme';

const STATUS_LABELS: Record<ApplicationStatus, string> = {
  prequalifying: 'Pre-calificando',
  incomplete_docs: 'Docs incompletos',
  ready_for_review: 'Listo para revisar',
  sent_to_landlord: 'Enviado a propietario',
  approved: 'Aprobado',
  rejected: 'Descartado',
};

const STICKY_FIRST_COL_SX = {
  position: 'sticky',
  left: 0,
  zIndex: 1,
  bgcolor: designTokens.surfaceWhite,
  borderRight: `1px solid ${designTokens.border}`,
  minWidth: 190,
  fontWeight: 500,
  color: designTokens.slateText,
} as const;

export function CandidateComparisonPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const rawIds = searchParams.get('ids') ?? '';
  const ids = rawIds
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  const { data, isLoading, isError } = useCompareCandidatesQuery(id, ids);

  if (ids.length < 2) {
    return (
      <Stack spacing={2}>
        <Alert severity="info">
          Selecciona entre 2 y 4 postulantes desde el panel de la propiedad para compararlos lado a lado.
        </Alert>
        <Box>
          <Button
            component={RouterLink}
            to={`/dashboard/properties/${id}`}
            variant="outlined"
            startIcon={<ArrowBackIcon />}
          >
            Volver a la propiedad
          </Button>
        </Box>
      </Stack>
    );
  }

  if (isLoading) {
    return (
      <Stack spacing={3} aria-busy="true" aria-label="Cargando comparación">
        <Box sx={{ maxWidth: 420 }}>
          <Skeleton variant="text" width={160} height={22} />
          <Skeleton variant="text" width="85%" height={34} />
          <Skeleton variant="text" width="55%" height={20} />
        </Box>
        <Paper variant="outlined" sx={{ p: 2.5 }}>
          <Stack spacing={1.5}>
            {Array.from({ length: 7 }).map((_, idx) => (
              <Skeleton key={idx} variant="rounded" height={38} />
            ))}
          </Stack>
        </Paper>
      </Stack>
    );
  }

  if (isError || !data) {
    return (
      <Stack spacing={2}>
        <Alert severity="error">
          No pudimos cargar la comparación de postulantes.
        </Alert>
        <Box>
          <Button
            component={RouterLink}
            to={`/dashboard/properties/${id}`}
            variant="outlined"
            startIcon={<ArrowBackIcon />}
          >
            Volver a la propiedad
          </Button>
        </Box>
      </Stack>
    );
  }

  const { property, candidates } = data;
  const targetMultiplier = property.rules?.income_multiplier ?? 3;

  return (
    <Stack spacing={3}>
      <Box>
        <Button
          component={RouterLink}
          to={`/dashboard/properties/${id}`}
          startIcon={<ArrowBackIcon />}
          size="small"
          sx={{ mb: 0.75 }}
        >
          Volver a {property.title}
        </Button>
        <Typography variant="h5" component="h1" sx={{ mb: 0.5 }}>
          Comparación lado a lado ({candidates.length} postulantes)
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {property.title} · {property.comuna} · Regla base {targetMultiplier}x
        </Typography>
      </Box>

      <TableContainer
        component={Paper}
        variant="outlined"
        sx={{ overflowX: 'auto' }}
      >
        <Table
          size="small"
          aria-label="Tabla de comparación de postulantes"
          sx={{ minWidth: 620 }}
        >
          <TableHead>
            <TableRow>
              <TableCell
                sx={{
                  ...STICKY_FIRST_COL_SX,
                  bgcolor: designTokens.surfaceSubtle,
                  fontWeight: 600,
                }}
              >
                Criterio
              </TableCell>
              {candidates.map((c) => (
                <TableCell
                  key={c.application_id}
                  sx={{ minWidth: 195, verticalAlign: 'top', py: 1.75 }}
                >
                  <Stack spacing={0.75}>
                    <Stack
                      direction="row"
                      spacing={0.75}
                      alignItems="center"
                      flexWrap="wrap"
                      useFlexGap
                    >
                      <Typography
                        variant="subtitle2"
                        fontWeight={700}
                        color="text.primary"
                      >
                        {c.primary_name}
                      </Typography>
                      <Chip
                        size="small"
                        variant="outlined"
                        label={STATUS_LABELS[c.status] ?? c.status}
                        sx={{ height: 20, fontSize: '0.7rem' }}
                      />
                    </Stack>
                    <Button
                      component={RouterLink}
                      to={`/dashboard/applications/${c.application_id}`}
                      size="small"
                      endIcon={<ArrowOutwardIcon sx={{ fontSize: 14 }} />}
                      sx={{
                        alignSelf: 'flex-start',
                        px: 0.5,
                        py: 0.25,
                        minHeight: 26,
                        minWidth: 0,
                      }}
                    >
                      Ver carpeta
                    </Button>
                  </Stack>
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody sx={{ fontVariantNumeric: 'tabular-nums' }}>
            <TableRow hover>
              <TableCell sx={STICKY_FIRST_COL_SX}>Renta líquida verificada</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id} sx={{ fontWeight: 600 }}>
                  {c.verified_income_clp !== null
                    ? formatClp(c.verified_income_clp)
                    : 'Pendiente'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow hover>
              <TableCell sx={STICKY_FIRST_COL_SX}>Relación renta / arriendo</TableCell>
              {candidates.map((c) => {
                const meetsTarget =
                  c.income_ratio !== null && c.income_ratio >= targetMultiplier;
                return (
                  <TableCell key={c.application_id}>
                    {c.income_ratio !== null ? (
                      <Typography
                        component="span"
                        variant="body2"
                        fontWeight={700}
                        sx={{
                          color: meetsTarget
                            ? designTokens.emeraldDark
                            : designTokens.amberText,
                        }}
                      >
                        {`${c.income_ratio.toFixed(1)}x`}
                      </Typography>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                );
              })}
            </TableRow>
            <TableRow hover>
              <TableCell sx={STICKY_FIRST_COL_SX}>Estabilidad laboral (AFP 12m)</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {c.afp_months_paid !== null ? `${c.afp_months_paid}/12 AFP` : 'N/A'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow hover>
              <TableCell sx={STICKY_FIRST_COL_SX}>Antecedentes comerciales</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>{c.commercial_status}</TableCell>
              ))}
            </TableRow>
            <TableRow hover>
              <TableCell sx={STICKY_FIRST_COL_SX}>Complemento de renta / Aval</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {[
                    c.has_co_applicant ? 'Complemento' : null,
                    c.has_aval ? 'Aval' : null,
                  ]
                    .filter(Boolean)
                    .join(' + ') || 'Solo titular'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow hover>
              <TableCell sx={STICKY_FIRST_COL_SX}>Fecha deseada de ingreso</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {c.desired_move_in_date ?? 'No indicada'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow hover>
              <TableCell sx={STICKY_FIRST_COL_SX}>Mascotas</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {c.has_pets ? (
                    <Typography
                      component="span"
                      variant="body2"
                      sx={{
                        color: property.pets_allowed
                          ? 'text.primary'
                          : designTokens.amberText,
                        fontWeight: property.pets_allowed ? 400 : 600,
                      }}
                    >
                      Sí
                    </Typography>
                  ) : (
                    'No'
                  )}
                </TableCell>
              ))}
            </TableRow>
            <TableRow hover>
              <TableCell sx={{ ...STICKY_FIRST_COL_SX, borderBottom: 'none' }}>
                Alertas activas
              </TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id} sx={{ borderBottom: 'none' }}>
                  <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                    <Chip
                      label={`Rojas: ${c.active_red_count}`}
                      size="small"
                      color={c.active_red_count > 0 ? 'error' : 'default'}
                      variant="outlined"
                    />
                    <Chip
                      label={`Ámbar: ${c.active_amber_count}`}
                      size="small"
                      color={c.active_amber_count > 0 ? 'warning' : 'default'}
                      variant="outlined"
                    />
                    {c.dismissed_count > 0 ? (
                      <Chip
                        label={`Revisado (${c.dismissed_count})`}
                        size="small"
                        variant="outlined"
                      />
                    ) : null}
                  </Stack>
                </TableCell>
              ))}
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  );
}
