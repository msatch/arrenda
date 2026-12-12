import { useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Collapse,
  Divider,
  FormControlLabel,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import { formatClp } from '../applicant/chileanDocs';

type CurrencyMode = 'CLP' | 'UF';
type ChecklistProfile = 'dependent' | 'independent' | 'foreigner';

interface ChecklistDocItem {
  id: string;
  label: string;
  tip: string;
}

const DEFAULT_UF_CLP = 38500;
const MULTIPLIERS = [2.5, 3, 3.5, 4] as const;

const CHECKLIST_BY_PROFILE: Record<ChecklistProfile, ChecklistDocItem[]> = {
  dependent: [
    {
      id: 'dep-cedula',
      label: 'Cédula de Identidad vigente (ambos lados)',
      tip: 'Foto nítida o PDF legible de tu carnet vigente por ambos lados.',
    },
    {
      id: 'dep-liquidaciones',
      label: 'Últimas 3 liquidaciones de sueldo',
      tip: 'Descárgalas desde el portal de RR.HH. de tu empleador (Buk, Talana, Rex+ o similar).',
    },
    {
      id: 'dep-afp',
      label: 'Certificado de cotizaciones AFP (últimos 12 meses)',
      tip: 'Descárgalo en el portal de tu AFP o con ClaveÚnica en Previred (certificado con RUT del empleador).',
    },
    {
      id: 'dep-contrato',
      label: 'Contrato de trabajo o certificado de antigüedad',
      tip: 'Solicítalo al área de RR.HH. de tu empresa o descárgalo desde tu portal de trabajador.',
    },
    {
      id: 'dep-dicom',
      label: 'Informe Comercial (Dicom / CMF)',
      tip: 'Informe de Deudas gratuito en conocetudeuda.cmfchile.cl (ClaveÚnica) o Dicom Platinum / Destácame.',
    },
  ],
  independent: [
    {
      id: 'ind-cedula',
      label: 'Cédula de Identidad vigente (ambos lados)',
      tip: 'Foto nítida o PDF legible de tu carnet vigente por ambos lados.',
    },
    {
      id: 'ind-carpeta-sii',
      label: 'Carpeta Tributaria SII (para solicitar créditos)',
      tip: 'En sii.cl → Servicios Online → Situación Tributaria → Carpeta Tributaria Electrónica (para solicitar créditos).',
    },
    {
      id: 'ind-f22',
      label: 'Formulario 22 (F22 — Declaración Anual de Renta)',
      tip: 'En sii.cl → Servicios Online → Declaración de Renta → Consulta y seguimiento → Formulario 22.',
    },
    {
      id: 'ind-boletas',
      label: 'Boletas de honorarios (últimos 6 meses) o F29',
      tip: 'En sii.cl → Servicios Online → Boletas de Honorarios Electrónicas → Consultas sobre boletas (o Impuestos Mensuales para F29).',
    },
    {
      id: 'ind-dicom',
      label: 'Informe Comercial (Dicom / CMF)',
      tip: 'Informe de Deudas gratuito en conocetudeuda.cmfchile.cl (ClaveÚnica) o Dicom Platinum / Destácame.',
    },
  ],
  foreigner: [
    {
      id: 'ext-id',
      label: 'Cédula de Identidad chilena o Pasaporte + Visa / Residencia vigente',
      tip: 'Sube tu Cédula para Extranjeros vigente, o pasaporte junto al comprobante de residencia en trámite/aprobada.',
    },
    {
      id: 'ext-ingresos',
      label: 'Liquidaciones de sueldo (3 meses) o Carpeta Tributaria SII',
      tip: 'Si eres dependiente, últimas 3 liquidaciones + contrato; si eres independiente, Carpeta Tributaria en sii.cl.',
    },
    {
      id: 'ext-afp',
      label: 'Certificado de cotizaciones AFP (o respaldo bancario)',
      tip: 'Descárgalo en el portal de tu AFP o Previred. Si llevas poco tiempo en Chile, adjunta contrato y cartolas.',
    },
    {
      id: 'ext-dicom',
      label: 'Informe Comercial (Dicom / CMF)',
      tip: 'Informe de Deudas gratuito en conocetudeuda.cmfchile.cl (con ClaveÚnica) o Dicom / Destácame.',
    },
    {
      id: 'ext-aval',
      label: 'Antecedentes de Aval (si aplica)',
      tip: 'Muchos propietarios solicitan aval con residencia definitiva y renta líquida de 3x el arriendo.',
    },
  ],
};

const PROFILE_LABELS: Record<ChecklistProfile, string> = {
  dependent: 'Trabajador Dependiente',
  independent: 'Trabajador Independiente',
  foreigner: 'Extranjero',
};

export function RentCalculatorPage() {
  // Calculator state
  const [currency, setCurrency] = useState<CurrencyMode>('CLP');
  const [rentInput, setRentInput] = useState('650000');
  const [ufValueInput, setUfValueInput] = useState(String(DEFAULT_UF_CLP));
  const [commonExpensesInput, setCommonExpensesInput] = useState('95000');
  const [includeGc, setIncludeGc] = useState(true);
  const [multiplier, setMultiplier] = useState<number>(3);
  const [complementIncome, setComplementIncome] = useState(false);
  const [primaryIncomeInput, setPrimaryIncomeInput] = useState('');
  const [partnerIncomeInput, setPartnerIncomeInput] = useState('');

  // Checklist state
  const [profile, setProfile] = useState<ChecklistProfile>('dependent');
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [openTipIds, setOpenTipIds] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const ufValueClp = Math.max(1, Number(ufValueInput) || DEFAULT_UF_CLP);
  const rawRent = Math.max(0, Number(rentInput) || 0);
  const rentClp = currency === 'UF' ? Math.round(rawRent * ufValueClp) : Math.round(rawRent);
  const commonExpensesClp = Math.max(0, Number(commonExpensesInput) || 0);
  const monthlyBaseClp = rentClp + (includeGc ? commonExpensesClp : 0);
  const requiredIncomeClp = Math.round(monthlyBaseClp * multiplier);
  const perPersonTargetClp = complementIncome ? Math.ceil(requiredIncomeClp / 2) : requiredIncomeClp;

  const primaryIncomeClp = Math.max(0, Number(primaryIncomeInput) || 0);
  const partnerIncomeClp = complementIncome ? Math.max(0, Number(partnerIncomeInput) || 0) : 0;
  const combinedIncomeClp = primaryIncomeClp + partnerIncomeClp;
  const hasEnteredIncome = primaryIncomeInput.trim() !== '' || (complementIncome && partnerIncomeInput.trim() !== '');
  const meetsThreshold = requiredIncomeClp > 0 && combinedIncomeClp >= requiredIncomeClp;
  const actualRatio = monthlyBaseClp > 0 ? combinedIncomeClp / monthlyBaseClp : 0;

  const currentDocs = CHECKLIST_BY_PROFILE[profile];
  const checkedCount = useMemo(
    () => currentDocs.filter((item) => Boolean(checkedIds[item.id])).length,
    [currentDocs, checkedIds],
  );

  const toggleDoc = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleTip = (id: string) => {
    setOpenTipIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyWhatsApp = async () => {
    const rentLine =
      currency === 'UF'
        ? `${rawRent} UF (${formatClp(rentClp)} con UF a ${formatClp(ufValueClp)})`
        : formatClp(rentClp);

    const lines = [
      `Calculadora ${multiplier}x Arriendo Chile`,
      `• Arriendo: ${rentLine}`,
      includeGc ? `• Gastos comunes incluidos: ${formatClp(commonExpensesClp)}` : '• Sin gastos comunes en la base',
      `• Renta líquida requerida (${multiplier}x): ${formatClp(requiredIncomeClp)}`,
      ...(complementIncome
        ? [`• Con complemento de renta (2 personas): ~${formatClp(perPersonTargetClp)} c/u`]
        : []),
      ...(hasEnteredIncome
        ? [
            `• Tu renta líquida${complementIncome ? ' combinada' : ''}: ${formatClp(combinedIncomeClp)} (${actualRatio.toFixed(1)}x) → ${meetsThreshold ? 'Cumple' : 'No cumple'}`,
          ]
        : []),
      '',
      `Checklist (${PROFILE_LABELS[profile]} — ${checkedCount}/${currentDocs.length} listos):`,
      ...currentDocs.map((doc) => `${checkedIds[doc.id] ? '☑' : '☐'} ${doc.label}`),
    ];

    try {
      await navigator.clipboard?.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard may be unavailable in non-HTTPS environments
    }
  };

  return (
    <Stack spacing={3}>
      <Box
        sx={{
          p: 3,
          borderRadius: 2,
          bgcolor: '#0F172A',
          color: '#FFFFFF',
        }}
      >
        <Typography variant="h5" fontWeight={700} gutterBottom color="#FFFFFF">
          Calculadora 3x Arriendo Chile (CLP / UF) + Checklist de Documentos
        </Typography>
        <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.8)' }}>
          Calcula al instante la renta líquida exigida para arrendar en Chile y revisa qué
          documentos necesitas según tu perfil laboral.
        </Typography>
      </Box>

      {/* Calculator Card */}
      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2.5}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
              <Typography variant="subtitle1" fontWeight={600}>
                1. Calcula tu renta líquida requerida
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={currency}
                onChange={(_, val: CurrencyMode | null) => {
                  if (!val) return;
                  setCurrency(val);
                  setRentInput(val === 'UF' ? '18' : '650000');
                }}
                aria-label="Moneda del arriendo"
              >
                <ToggleButton value="CLP">CLP ($)</ToggleButton>
                <ToggleButton value="UF">UF</ToggleButton>
              </ToggleButtonGroup>
            </Stack>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label={currency === 'UF' ? 'Arriendo mensual (UF)' : 'Arriendo mensual (CLP)'}
                type="number"
                inputProps={{ min: 0, step: currency === 'UF' ? 0.5 : 10000 }}
                value={rentInput}
                onChange={(e) => setRentInput(e.target.value)}
                fullWidth
              />
              {currency === 'UF' && (
                <TextField
                  label="Valor UF (CLP)"
                  type="number"
                  inputProps={{ min: 1, step: 100 }}
                  value={ufValueInput}
                  onChange={(e) => setUfValueInput(e.target.value)}
                  fullWidth
                />
              )}
            </Stack>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
              <TextField
                label="Gastos comunes (CLP, opcional)"
                type="number"
                inputProps={{ min: 0, step: 5000 }}
                value={commonExpensesInput}
                onChange={(e) => setCommonExpensesInput(e.target.value)}
                fullWidth
              />
              <FormControlLabel
                control={
                  <Switch checked={includeGc} onChange={(e) => setIncludeGc(e.target.checked)} />
                }
                label="Incluir gastos comunes"
                sx={{ flexShrink: 0 }}
              />
            </Stack>

            <Box>
              <Typography variant="caption" color="text.secondary" display="block" mb={0.75}>
                Multiplicador de renta exigido
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={multiplier}
                onChange={(_, val: number | null) => {
                  if (val !== null) setMultiplier(val);
                }}
                aria-label="Multiplicador de renta"
              >
                {MULTIPLIERS.map((m) => (
                  <ToggleButton key={m} value={m}>
                    {m}x
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>

            <FormControlLabel
              control={
                <Switch
                  checked={complementIncome}
                  onChange={(e) => setComplementIncome(e.target.checked)}
                />
              }
              label="Complemento de renta (entre 2 personas)"
            />

            <Divider />

            {/* Live Result Box */}
            <Box
              sx={{
                p: 2.5,
                borderRadius: 2,
                border: '1px solid #A7F3D0',
                bgcolor: '#ECFDF5',
              }}
            >
              <Typography variant="caption" fontWeight={600} color="#047857">
                Renta líquida mínima requerida ({multiplier}x)
              </Typography>
              <Typography
                variant="h4"
                fontWeight={800}
                color="#0F172A"
                sx={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatClp(requiredIncomeClp)}
              </Typography>
              <Typography
                variant="caption"
                color="#334155"
                display="block"
                sx={{ fontVariantNumeric: 'tabular-nums' }}
              >
                Base mensual: {formatClp(monthlyBaseClp)}
                {currency === 'UF' ? ` (${rawRent} UF = ${formatClp(rentClp)})` : ''}
              </Typography>
              {complementIncome && (
                <Typography
                  variant="body2"
                  fontWeight={700}
                  color="#047857"
                  mt={1}
                  sx={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  Meta dividida en 2 personas: {formatClp(perPersonTargetClp)} c/u
                </Typography>
              )}
            </Box>

            {/* Optional Income Check */}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Tu renta líquida mensual (CLP)"
                type="number"
                placeholder="Ej: 2200000"
                value={primaryIncomeInput}
                onChange={(e) => setPrimaryIncomeInput(e.target.value)}
                fullWidth
              />
              {complementIncome && (
                <TextField
                  label="Renta líquida co-postulante (CLP)"
                  type="number"
                  placeholder="Ej: 1500000"
                  value={partnerIncomeInput}
                  onChange={(e) => setPartnerIncomeInput(e.target.value)}
                  fullWidth
                />
              )}
            </Stack>

            {hasEnteredIncome && (
              <Alert
                severity={meetsThreshold ? 'success' : 'warning'}
                icon={meetsThreshold ? <CheckCircleOutlineIcon /> : <ErrorOutlineIcon />}
              >
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Chip
                    size="small"
                    color={meetsThreshold ? 'success' : 'warning'}
                    label={meetsThreshold ? 'Cumple' : 'No cumple'}
                  />
                  <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    Renta {complementIncome ? 'combinada' : 'ingresada'}:{' '}
                    <strong>{formatClp(combinedIncomeClp)}</strong> ({actualRatio.toFixed(1)}x).
                    {!meetsThreshold && requiredIncomeClp > combinedIncomeClp
                      ? ` Faltan ${formatClp(requiredIncomeClp - combinedIncomeClp)} para llegar a ${multiplier}x.`
                      : ''}
                  </Typography>
                </Stack>
              </Alert>
            )}
          </Stack>
        </CardContent>
      </Card>

      {/* Interactive Document Checklist */}
      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
              <Typography variant="subtitle1" fontWeight={600}>
                2. Checklist de documentos para arrendar en Chile
              </Typography>
              <Chip
                size="small"
                variant="outlined"
                label={`${checkedCount} de ${currentDocs.length} listos`}
                sx={{ fontVariantNumeric: 'tabular-nums' }}
              />
            </Stack>

            <Tabs
              value={profile}
              onChange={(_, val: ChecklistProfile) => setProfile(val)}
              variant="scrollable"
              scrollButtons="auto"
              aria-label="Perfil laboral para checklist"
            >
              <Tab value="dependent" label="Trabajador Dependiente" />
              <Tab value="independent" label="Trabajador Independiente" />
              <Tab value="foreigner" label="Extranjero" />
            </Tabs>

            <Stack spacing={1}>
              {currentDocs.map((doc) => (
                <Box
                  key={doc.id}
                  sx={{
                    p: 1.25,
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                  }}
                >
                  <Stack
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    spacing={1}
                  >
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={Boolean(checkedIds[doc.id])}
                          onChange={() => toggleDoc(doc.id)}
                        />
                      }
                      label={<Typography variant="body2">{doc.label}</Typography>}
                    />
                    <Button
                      size="small"
                      variant="text"
                      startIcon={<HelpOutlineIcon />}
                      onClick={() => toggleTip(doc.id)}
                      sx={{ flexShrink: 0 }}
                    >
                      ¿Dónde lo descargo?
                    </Button>
                  </Stack>
                  <Collapse in={Boolean(openTipIds[doc.id])}>
                    <Alert severity="info" variant="outlined" sx={{ mt: 1 }}>
                      {doc.tip}
                    </Alert>
                  </Collapse>
                </Box>
              ))}
            </Stack>

            <Button
              variant="contained"
              startIcon={<ContentCopyIcon />}
              onClick={() => void handleCopyWhatsApp()}
              fullWidth
            >
              {copied
                ? 'Resultado y checklist copiados'
                : 'Copiar resultado y checklist para WhatsApp'}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {/* Subtle Broker CTA */}
      <Card
        variant="outlined"
        sx={{
          borderColor: '#0F172A',
          bgcolor: '#0F172A',
          color: '#FFFFFF',
          borderRadius: 2,
        }}
      >
        <CardContent>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
          >
            <Box>
              <Typography variant="subtitle2" fontWeight={700} color="#FFFFFF">
                ¿Eres corredor? Evalúa postulantes en 5 minutos gratis
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.78)' }}>
                Recibe documentos ordenados, cruza liquidaciones con AFP y envía una Ficha lista al
                propietario.
              </Typography>
            </Box>
            <Button
              component={RouterLink}
              to="/register"
              variant="contained"
              size="small"
              sx={{
                flexShrink: 0,
                bgcolor: '#059669',
                '&:hover': { bgcolor: '#047857' },
              }}
            >
              Crear cuenta gratis
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
