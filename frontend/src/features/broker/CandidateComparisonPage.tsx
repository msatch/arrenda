import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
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
import { useCompareCandidatesQuery } from '../../api/properties';
import { formatClp } from '../../shared/utils/chile';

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
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (isError || !data) {
    return (
      <Alert severity="error">
        No pudimos cargar la comparación de postulantes.
      </Alert>
    );
  }

  const { property, candidates } = data;

  return (
    <Stack spacing={3}>
      <Box>
        <Button
          component={RouterLink}
          to={`/dashboard/properties/${id}`}
          startIcon={<ArrowBackIcon />}
          size="small"
          sx={{ mb: 1 }}
        >
          Volver a {property.title}
        </Button>
        <Typography variant="h5" component="h1">
          Comparación lado a lado ({candidates.length} postulantes)
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {property.title} · {property.comuna}
        </Typography>
      </Box>

      <TableContainer component={Paper} variant="outlined">
        <Table size="small" aria-label="Tabla de comparación de postulantes">
          <TableHead>
            <TableRow>
              <TableCell sx={{ fontWeight: 600 }}>Criterio</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id} sx={{ fontWeight: 600 }}>
                  <Stack spacing={0.5}>
                    <Typography variant="subtitle2" fontWeight={600}>
                      {c.primary_name}
                    </Typography>
                    <Button
                      component={RouterLink}
                      to={`/dashboard/applications/${c.application_id}`}
                      size="small"
                      sx={{ alignSelf: 'flex-start', p: 0, minWidth: 0 }}
                    >
                      Ver carpeta
                    </Button>
                  </Stack>
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody sx={{ fontVariantNumeric: 'tabular-nums' }}>
            <TableRow>
              <TableCell>Renta líquida verificada</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {c.verified_income_clp !== null
                    ? formatClp(c.verified_income_clp)
                    : 'Pendiente'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell>Relación renta / arriendo</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {c.income_ratio !== null ? `${c.income_ratio.toFixed(1)}x` : '—'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell>Estabilidad laboral (AFP 12m)</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {c.afp_months_paid !== null ? `${c.afp_months_paid}/12 AFP` : 'N/A'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell>Antecedentes comerciales</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>{c.commercial_status}</TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell>Complemento de renta / Aval</TableCell>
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
            <TableRow>
              <TableCell>Fecha deseada de ingreso</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {c.desired_move_in_date ?? 'No indicada'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell>Mascotas</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  {c.has_pets ? 'Sí' : 'No'}
                </TableCell>
              ))}
            </TableRow>
            <TableRow>
              <TableCell>Alertas activas</TableCell>
              {candidates.map((c) => (
                <TableCell key={c.application_id}>
                  <Stack direction="row" spacing={0.5} flexWrap="wrap">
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
