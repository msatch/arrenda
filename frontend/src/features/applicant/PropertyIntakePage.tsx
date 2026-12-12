import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  FormLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import type { EmploymentType } from '../../shared/types/domain';
import { ApiError } from '../../api/client';
import {
  createPublicApplication,
  getPublicProperty,
  type PublicPropertyResponse,
} from './api';
import {
  formatClp,
  formatRent,
  LEY_21719_CONSENT_TEXT,
  validateRut,
} from './chileanDocs';

export function PropertyIntakePage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<PublicPropertyResponse | null>(null);

  // Form state
  const [fullName, setFullName] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [email, setEmail] = useState('');
  const [rut, setRut] = useState('');
  const [desiredMoveInDate, setDesiredMoveInDate] = useState('');
  const [occupantsCount, setOccupantsCount] = useState('1');
  const [hasPets, setHasPets] = useState(false);
  const [petDetails, setPetDetails] = useState('');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('dependent');
  const [declaredIncomeClp, setDeclaredIncomeClp] = useState('');
  const [willComplementIncome, setWillComplementIncome] = useState(false);
  const [partnerDeclaredIncomeClp, setPartnerDeclaredIncomeClp] = useState('');
  const [hasAval, setHasAval] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [softFiltered, setSoftFiltered] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    getPublicProperty(slug)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setLoadError('Esta propiedad no existe o ya no está recibiendo postulaciones.');
        } else {
          setLoadError('No pudimos cargar los datos de la propiedad. Intenta nuevamente.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!fullName.trim() || !whatsappPhone.trim() || !email.trim()) {
      setFormError('Por favor completa tu nombre, WhatsApp y correo electrónico.');
      return;
    }

    if (rut.trim() && !validateRut(rut.trim())) {
      setFormError('RUT inválido: verifica el dígito verificador.');
      return;
    }

    const incomeNum = Number(declaredIncomeClp);
    if (!Number.isFinite(incomeNum) || incomeNum <= 0) {
      setFormError('Ingresa tu renta líquida mensual aproximada.');
      return;
    }

    if (!consentAccepted) {
      setFormError('Debes aceptar la autorización de privacidad (Ley 21.719) para continuar.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await createPublicApplication(slug, {
        full_name: fullName.trim(),
        whatsapp_phone: whatsappPhone.trim(),
        email: email.trim(),
        rut: rut.trim() || null,
        desired_move_in_date: desiredMoveInDate || new Date().toISOString().slice(0, 10),
        occupants_count: Math.max(1, Number(occupantsCount) || 1),
        has_pets: hasPets,
        pet_details: hasPets ? petDetails.trim() || null : null,
        employment_type: employmentType,
        declared_income_clp: Math.round(incomeNum),
        will_complement_income: willComplementIncome,
        partner_declared_income_clp:
          willComplementIncome && partnerDeclaredIncomeClp
            ? Math.round(Number(partnerDeclaredIncomeClp))
            : null,
        has_aval: hasAval,
        consent_accepted: consentAccepted,
      });

      if (response.prequal_passed === false) {
        setSoftFiltered(true);
      } else {
        navigate(`/apply/${response.resume_token}`);
      }
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'No pudimos enviar tu postulación. Intenta nuevamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Stack alignItems="center" py={6} spacing={2}>
        <Typography variant="h6" fontWeight={700}>
          Postulación de arriendo
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Enlace: /p/{slug}
        </Typography>
        <CircularProgress />
        <Typography variant="body2" color="text.secondary">
          Cargando propiedad...
        </Typography>
      </Stack>
    );
  }

  if (loadError || !data) {
    return (
      <Alert severity="error" variant="outlined">
        {loadError ?? 'No se encontró la propiedad solicitada.'}
      </Alert>
    );
  }

  const { property, broker } = data;

  if (softFiltered) {
    return (
      <Card variant="outlined">
        <CardContent>
          <Stack spacing={2} alignItems="flex-start">
            <CheckCircleOutlineIcon color="primary" fontSize="large" />
            <Typography variant="h6" fontWeight={600}>
              Recibimos tus datos
            </Typography>
            <Typography variant="body1">
              Recibimos tus datos; el corredor revisará tu postulación y te contactará por WhatsApp.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Propiedad: {property.title} ({property.comuna}) — {broker.full_name}
              {broker.agency_name ? ` · ${broker.agency_name}` : ''}
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  return (
    <Stack spacing={3}>
      {/* Broker branding & Property summary */}
      <Card
        variant="outlined"
        sx={{
          borderColor: '#E2E8F0',
          borderRadius: 2,
          overflow: 'hidden',
        }}
      >
        <Box sx={{ bgcolor: '#0F172A', color: '#FFFFFF', px: 2.5, py: 2 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            {broker.logo_url ? (
              <Avatar src={broker.logo_url} alt={broker.agency_name ?? broker.full_name} />
            ) : (
              <Avatar sx={{ bgcolor: '#059669', color: '#FFFFFF', fontWeight: 700 }}>
                {broker.full_name.slice(0, 1).toUpperCase()}
              </Avatar>
            )}
            <Box>
              <Typography variant="subtitle2" fontWeight={700} color="#FFFFFF">
                {broker.agency_name ?? broker.full_name}
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.75)' }}>
                Corredor: {broker.full_name}
              </Typography>
            </Box>
          </Stack>
        </Box>
        <CardContent sx={{ p: 2.5 }}>
          <Stack spacing={1.5}>
            <Box>
              <Typography variant="h6" fontWeight={700} color="#0F172A">
                {property.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {property.comuna}
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip
                size="small"
                sx={{
                  bgcolor: '#ECFDF5',
                  color: '#047857',
                  fontWeight: 600,
                  fontVariantNumeric: 'tabular-nums',
                }}
                label={`Arriendo: ${formatRent(property.rent_amount, property.rent_currency)}`}
              />
              {property.common_expenses_clp > 0 && (
                <Chip
                  size="small"
                  variant="outlined"
                  sx={{ borderColor: '#E2E8F0', fontVariantNumeric: 'tabular-nums' }}
                  label={`Gastos comunes: ${formatClp(property.common_expenses_clp)}`}
                />
              )}
              <Chip
                size="small"
                variant="outlined"
                sx={{ borderColor: '#E2E8F0' }}
                label={property.pets_allowed ? 'Acepta mascotas' : 'No acepta mascotas'}
              />
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {/* 60-second Pre-Qualification Form */}
      <Card variant="outlined">
        <CardContent>
          <Box component="form" onSubmit={handleSubmit} noValidate>
            <Stack spacing={2.5}>
              <Box>
                <Typography variant="h6" fontWeight={600}>
                  Pre-calificación rápida (60 segundos)
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Completa estos datos básicos para iniciar tu postulación de arriendo.
                </Typography>
              </Box>

              {formError && <Alert severity="error">{formError}</Alert>}

              <TextField
                label="Nombre completo"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                fullWidth
              />

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="WhatsApp"
                  placeholder="+56 9 1234 5678"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  required
                  fullWidth
                />
                <TextField
                  label="Correo electrónico"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  fullWidth
                />
              </Stack>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="RUT (opcional)"
                  placeholder="12.345.678-9"
                  value={rut}
                  onChange={(e) => setRut(e.target.value)}
                  fullWidth
                />
                <TextField
                  label="Fecha estimada de mudanza"
                  type="date"
                  InputLabelProps={{ shrink: true }}
                  value={desiredMoveInDate}
                  onChange={(e) => setDesiredMoveInDate(e.target.value)}
                  fullWidth
                />
              </Stack>

              <TextField
                label="Cantidad de ocupantes"
                type="number"
                inputProps={{ min: 1, max: 20 }}
                value={occupantsCount}
                onChange={(e) => setOccupantsCount(e.target.value)}
                fullWidth
              />

              <FormControl component="fieldset">
                <FormLabel component="legend">¿Tienes mascotas?</FormLabel>
                <RadioGroup
                  row
                  value={hasPets ? 'yes' : 'no'}
                  onChange={(e) => setHasPets(e.target.value === 'yes')}
                >
                  <FormControlLabel value="no" control={<Radio />} label="No" />
                  <FormControlLabel value="yes" control={<Radio />} label="Sí" />
                </RadioGroup>
              </FormControl>

              {hasPets && (
                <TextField
                  label="Tipo y tamaño de mascota"
                  placeholder="Ej: Perro pequeño, gato"
                  value={petDetails}
                  onChange={(e) => setPetDetails(e.target.value)}
                  fullWidth
                />
              )}

              <TextField
                select
                label="Perfil laboral"
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                fullWidth
              >
                <MenuItem value="dependent">Trabajador Dependiente</MenuItem>
                <MenuItem value="independent">Independiente / Honorarios / Empresa</MenuItem>
                <MenuItem value="mixed">Mixto</MenuItem>
              </TextField>

              <TextField
                label="Renta líquida mensual aproximada (CLP)"
                type="number"
                inputProps={{ min: 0, step: 50000 }}
                placeholder="Ej: 1800000"
                value={declaredIncomeClp}
                onChange={(e) => setDeclaredIncomeClp(e.target.value)}
                required
                fullWidth
              />

              <FormControlLabel
                control={
                  <Switch
                    checked={willComplementIncome}
                    onChange={(e) => setWillComplementIncome(e.target.checked)}
                  />
                }
                label="Haré complemento de renta con co-postulante"
              />

              {willComplementIncome && (
                <TextField
                  label="Renta líquida aproximada del co-postulante (CLP, opcional)"
                  type="number"
                  inputProps={{ min: 0, step: 50000 }}
                  value={partnerDeclaredIncomeClp}
                  onChange={(e) => setPartnerDeclaredIncomeClp(e.target.value)}
                  fullWidth
                />
              )}

              <FormControlLabel
                control={
                  <Switch
                    checked={hasAval}
                    onChange={(e) => setHasAval(e.target.checked)}
                  />
                }
                label="Cuento con aval (codeudor solidario)"
              />

              <Divider />

              <FormControlLabel
                control={
                  <Checkbox
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                  />
                }
                label={
                  <Typography variant="caption" color="text.secondary">
                    {LEY_21719_CONSENT_TEXT}
                  </Typography>
                }
              />

              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={submitting}
                fullWidth
              >
                {submitting ? 'Enviando postulación...' : 'Continuar a carga de documentos'}
              </Button>
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </Stack>
  );
}
