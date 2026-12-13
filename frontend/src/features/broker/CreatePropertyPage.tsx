import { useState, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  FormGroup,
  Grid2 as Grid,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AutoFixHighOutlinedIcon from '@mui/icons-material/AutoFixHighOutlined';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ContentCopyOutlinedIcon from '@mui/icons-material/ContentCopyOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { ApiError } from '../../api/client';
import { useAuth } from '../../app/auth';
import {
  useCreatePropertyMutation,
  usePrefillPropertyUrlMutation,
} from '../../api/properties';
import type {
  AvalPolicy,
  DocumentType,
  Property,
  RentCurrency,
} from '../../shared/types/domain';
import { formatClp, formatUf } from '../../shared/utils/chile';
import { designTokens } from '../../theme';
import {
  buildPublicPropertyUrl,
  buildWhatsAppInviteTemplate,
  copyTextToClipboard,
} from './whatsapp';

const DOC_OPTIONS: Array<{ value: DocumentType; label: string }> = [
  { value: 'cedula', label: 'Cédula de identidad vigente' },
  { value: 'liquidacion', label: 'Últimas liquidaciones de sueldo' },
  { value: 'afp_12m', label: 'Certificado de 12 cotizaciones AFP' },
  { value: 'contrato', label: 'Contrato de trabajo / Antigüedad' },
  { value: 'dicom_cmf', label: 'Informe comercial (Dicom / CMF)' },
  { value: 'carpeta_sii', label: 'Carpeta Tributaria SII (Independiente)' },
];

const DEFAULT_REQUIRED_DOCS: DocumentType[] = [
  'cedula',
  'liquidacion',
  'afp_12m',
  'dicom_cmf',
];

const REFERENCE_UF_CLP = 38500;

export function CreatePropertyPage() {
  const { broker } = useAuth();
  const createMutation = useCreatePropertyMutation();
  const prefillMutation = usePrefillPropertyUrlMutation();

  const [sourceUrl, setSourceUrl] = useState('');
  const [title, setTitle] = useState('');
  const [comuna, setComuna] = useState('');
  const [rentCurrency, setRentCurrency] = useState<RentCurrency>('CLP');
  const [rentAmount, setRentAmount] = useState('');
  const [commonExpensesClp, setCommonExpensesClp] = useState('0');
  const [petsAllowed, setPetsAllowed] = useState(false);
  const [availableFrom, setAvailableFrom] = useState('');

  // Chilean defaults per Spec 01 §1.2
  const [incomeMultiplier, setIncomeMultiplier] = useState<number>(3.0);
  const [includeGc, setIncludeGc] = useState(false);
  const [allowCoApplicant, setAllowCoApplicant] = useState(true);
  const [avalPolicy, setAvalPolicy] = useState<AvalPolicy>('if_needed');
  const [minTenureMonths, setMinTenureMonths] = useState<number>(6);
  const [requiredDocs, setRequiredDocs] = useState<DocumentType[]>(
    DEFAULT_REQUIRED_DOCS,
  );

  const [createdProperty, setCreatedProperty] = useState<Property | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [prefillInfo, setPrefillInfo] = useState<string | null>(null);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);

  const numericRent = Number(rentAmount);
  const numericGc = Math.max(0, Number(commonExpensesClp) || 0);
  const hasValidRent = Number.isFinite(numericRent) && numericRent > 0;
  const estimatedRentClp = hasValidRent
    ? rentCurrency === 'UF'
      ? Math.round(numericRent * REFERENCE_UF_CLP)
      : Math.round(numericRent)
    : 0;
  const estimatedRequiredIncomeClp = hasValidRent
    ? Math.round((estimatedRentClp + (includeGc ? numericGc : 0)) * incomeMultiplier)
    : 0;

  const rentHelperText = hasValidRent
    ? rentCurrency === 'UF'
      ? `${formatUf(numericRent, 1)} (~${formatClp(estimatedRentClp)} CLP)`
      : `${formatClp(Math.round(numericRent))} CLP`
    : undefined;

  const gcHelperText =
    numericGc > 0 ? `${formatClp(Math.round(numericGc))} CLP` : undefined;

  const handlePrefill = async () => {
    if (!sourceUrl.trim()) return;
    setPrefillInfo(null);
    setErrorMessage(null);

    try {
      const result = await prefillMutation.mutateAsync(sourceUrl.trim());
      if (result.title) setTitle(result.title);
      if (result.comuna) setComuna(result.comuna);
      if (result.rent_amount) setRentAmount(String(result.rent_amount));
      if (result.rent_currency) setRentCurrency(result.rent_currency);
      if (result.common_expenses_clp !== null) {
        setCommonExpensesClp(String(result.common_expenses_clp));
      }
      if (result.pets_allowed !== null) setPetsAllowed(result.pets_allowed);
      setPrefillInfo('Datos sugeridos desde el enlace. Revísalos antes de guardar.');
    } catch {
      setPrefillInfo(
        'No pudimos leer datos desde ese enlace, pero puedes completar los campos manualmente.',
      );
    }
  };

  const toggleDoc = (doc: DocumentType) => {
    setRequiredDocs((prev) =>
      prev.includes(doc) ? prev.filter((item) => item !== doc) : [...prev, doc],
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const parsedRent = Number(rentAmount);
    const parsedGc = Number(commonExpensesClp || '0');
    if (!Number.isFinite(parsedRent) || parsedRent <= 0) {
      setErrorMessage('Ingresa un canon de arriendo mayor a 0.');
      return;
    }

    try {
      const created = await createMutation.mutateAsync({
        source_url: sourceUrl.trim() || null,
        title: title.trim(),
        comuna: comuna.trim(),
        rent_amount: Math.round(parsedRent),
        rent_currency: rentCurrency,
        common_expenses_clp: Math.max(0, Math.round(parsedGc)),
        pets_allowed: petsAllowed,
        available_from: availableFrom || null,
        rules: {
          income_multiplier: incomeMultiplier,
          include_gc: includeGc,
          allow_co_applicant: allowCoApplicant,
          aval_policy: avalPolicy,
          min_tenure_months: minTenureMonths,
          required_docs: requiredDocs,
        },
      });
      setCreatedProperty(created);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'No pudimos crear la propiedad. Revisa los datos e intenta nuevamente.',
      );
    }
  };

  if (createdProperty) {
    const publicUrl = buildPublicPropertyUrl(createdProperty.slug);
    const whatsAppTemplate = buildWhatsAppInviteTemplate(createdProperty, broker);

    return (
      <Stack spacing={3} maxWidth="md">
        <Alert severity="success" icon={<CheckCircleOutlineIcon />}>
          Propiedad creada con éxito. Ya puedes compartir tu enlace de postulación por WhatsApp o PortalInmobiliario.
        </Alert>

        <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
          <Box sx={{ bgcolor: designTokens.navy, color: '#FFFFFF', px: 3, py: 2.25 }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1}
            >
              <Box>
                <Typography variant="h6" color="#FFFFFF">
                  {createdProperty.title}
                </Typography>
                <Typography variant="caption" sx={{ color: designTokens.onNavyMuted }}>
                  {createdProperty.comuna} · {publicUrl}
                </Typography>
              </Box>
              <Chip label="Enlace activo" color="success" size="small" />
            </Stack>
          </Box>

          <Box sx={{ p: 3 }}>
            <Stack spacing={2.5}>
              <TextField
                label="Mensaje listo para WhatsApp"
                value={whatsAppTemplate}
                multiline
                minRows={3}
                InputProps={{ readOnly: true }}
                fullWidth
              />

              <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                <Button
                  variant="contained"
                  startIcon={<WhatsAppIcon />}
                  onClick={async () => {
                    await copyTextToClipboard(whatsAppTemplate);
                    setSnackbarMessage('Mensaje copiado para WhatsApp');
                  }}
                >
                  Copiar mensaje para WhatsApp
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<ContentCopyOutlinedIcon />}
                  onClick={async () => {
                    await copyTextToClipboard(publicUrl);
                    setSnackbarMessage('Enlace copiado al portapapeles');
                  }}
                >
                  Copiar enlace
                </Button>
                <Button
                  component={RouterLink}
                  to={`/dashboard/properties/${createdProperty.id}`}
                  variant="text"
                >
                  Ir al panel de la propiedad
                </Button>
              </Stack>
            </Stack>
          </Box>
        </Paper>

        <Snackbar
          open={Boolean(snackbarMessage)}
          autoHideDuration={3000}
          onClose={() => setSnackbarMessage(null)}
          message={snackbarMessage}
        />
      </Stack>
    );
  }

  return (
    <Stack spacing={3} maxWidth="md">
      <Box>
        <Button
          component={RouterLink}
          to="/dashboard"
          startIcon={<ArrowBackIcon />}
          size="small"
          sx={{ mb: 1 }}
        >
          Volver a propiedades
        </Button>
        <Typography variant="h5" component="h1" sx={{ mb: 0.5 }}>
          Nueva propiedad en arriendo
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Configura tu enlace en 30 segundos con reglas prellenadas para el mercado chileno.
        </Typography>
      </Box>

      {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}
      {prefillInfo ? <Alert severity="info">{prefillInfo}</Alert> : null}

      <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3.5 } }}>
        <Box component="form" onSubmit={handleSubmit}>
          <Stack spacing={3.5}>
            <Box>
              <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1.25 }}>
                1. Autocompletar desde portal (opcional)
              </Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <TextField
                  label="Enlace de PortalInmobiliario, TocToc o Yapo"
                  placeholder="https://www.portalinmobiliario.com/..."
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  fullWidth
                />
                <Button
                  variant="outlined"
                  startIcon={<AutoFixHighOutlinedIcon />}
                  onClick={() => void handlePrefill()}
                  disabled={prefillMutation.isPending || !sourceUrl.trim()}
                  sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                >
                  {prefillMutation.isPending
                    ? 'Leyendo...'
                    : 'Autocompletar desde enlace'}
                </Button>
              </Stack>
            </Box>

            <Divider />

            <Box>
              <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1.5 }}>
                2. Datos del arriendo
              </Typography>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 8 }}>
                  <TextField
                    label="Título de la propiedad"
                    placeholder="Ej. Depto 2D2B Providencia cerca Metro Pedro de Valdivia"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                    fullWidth
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    label="Comuna"
                    placeholder="Ej. Providencia"
                    value={comuna}
                    onChange={(e) => setComuna(e.target.value)}
                    required
                    fullWidth
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    display="block"
                    sx={{ mb: 0.5 }}
                  >
                    Moneda
                  </Typography>
                  <ToggleButtonGroup
                    value={rentCurrency}
                    exclusive
                    size="small"
                    fullWidth
                    onChange={(_e, val: RentCurrency | null) => {
                      if (val) setRentCurrency(val);
                    }}
                  >
                    <ToggleButton value="CLP">CLP</ToggleButton>
                    <ToggleButton value="UF">UF</ToggleButton>
                  </ToggleButtonGroup>
                </Grid>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <TextField
                    label={`Canon de arriendo (${rentCurrency})`}
                    type="number"
                    value={rentAmount}
                    onChange={(e) => setRentAmount(e.target.value)}
                    helperText={rentHelperText}
                    required
                    fullWidth
                    inputProps={{ min: 1, inputMode: 'numeric' }}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <TextField
                    label="Gastos comunes (CLP)"
                    type="number"
                    value={commonExpensesClp}
                    onChange={(e) => setCommonExpensesClp(e.target.value)}
                    helperText={gcHelperText}
                    fullWidth
                    inputProps={{ min: 0, inputMode: 'numeric' }}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <TextField
                    label="Disponible desde"
                    type="date"
                    value={availableFrom}
                    onChange={(e) => setAvailableFrom(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    fullWidth
                  />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={petsAllowed}
                        onChange={(e) => setPetsAllowed(e.target.checked)}
                      />
                    }
                    label="Acepta mascotas"
                  />
                </Grid>
              </Grid>
            </Box>

            <Divider />

            <Box>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1}
                sx={{ mb: 1.5 }}
              >
                <Typography variant="subtitle1" fontWeight={600}>
                  3. Reglas de pre-calificación (valores chilenos por defecto)
                </Typography>
                {estimatedRequiredIncomeClp > 0 && (
                  <Chip
                    size="small"
                    color="success"
                    label={`Renta mínima exigida: ${formatClp(estimatedRequiredIncomeClp)}`}
                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                  />
                )}
              </Stack>

              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    select
                    label="Multiplicador de renta"
                    value={incomeMultiplier}
                    onChange={(e) => setIncomeMultiplier(Number(e.target.value))}
                    fullWidth
                  >
                    <MenuItem value={2.5}>2,5x arriendo</MenuItem>
                    <MenuItem value={3.0}>3,0x arriendo (recomendado)</MenuItem>
                    <MenuItem value={3.5}>3,5x arriendo</MenuItem>
                    <MenuItem value={4.0}>4,0x arriendo</MenuItem>
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    select
                    label="Aval / Codeudor solidario"
                    value={avalPolicy}
                    onChange={(e) => setAvalPolicy(e.target.value as AvalPolicy)}
                    fullWidth
                  >
                    <MenuItem value="always_required">Siempre requerido</MenuItem>
                    <MenuItem value="if_needed">Solo si no cumple requisitos</MenuItem>
                    <MenuItem value="not_required">No requerido</MenuItem>
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    select
                    label="Antigüedad laboral mínima"
                    value={minTenureMonths}
                    onChange={(e) => setMinTenureMonths(Number(e.target.value))}
                    fullWidth
                  >
                    <MenuItem value={0}>Sin mínimo</MenuItem>
                    <MenuItem value={6}>6 meses</MenuItem>
                    <MenuItem value={12}>12 meses</MenuItem>
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={includeGc}
                        onChange={(e) => setIncludeGc(e.target.checked)}
                      />
                    }
                    label="Incluir gastos comunes en el cálculo de renta"
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={allowCoApplicant}
                        onChange={(e) => setAllowCoApplicant(e.target.checked)}
                      />
                    }
                    label="Permitir complemento de renta (co-postulante)"
                  />
                </Grid>
              </Grid>
            </Box>

            <Divider />

            <Box>
              <Typography variant="subtitle1" fontWeight={600} sx={{ mb: 1 }}>
                4. Documentos solicitados
              </Typography>
              <FormGroup>
                <Grid container spacing={0.5}>
                  {DOC_OPTIONS.map((option) => (
                    <Grid key={option.value} size={{ xs: 12, sm: 6 }}>
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={requiredDocs.includes(option.value)}
                            onChange={() => toggleDoc(option.value)}
                          />
                        }
                        label={<Typography variant="body2">{option.label}</Typography>}
                      />
                    </Grid>
                  ))}
                </Grid>
              </FormGroup>
            </Box>

            <Divider />

            <Stack direction="row" spacing={1.5} justifyContent="flex-end">
              <Button component={RouterLink} to="/dashboard" variant="outlined">
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="contained"
                disabled={createMutation.isPending}
              >
                {createMutation.isPending
                  ? 'Creando propiedad...'
                  : 'Crear enlace de arriendo'}
              </Button>
            </Stack>
          </Stack>
        </Box>
      </Paper>
    </Stack>
  );
}
