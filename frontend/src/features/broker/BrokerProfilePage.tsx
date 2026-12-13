import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CreditCardOutlinedIcon from '@mui/icons-material/CreditCardOutlined';
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined';
import {
  useBrokerMeQuery,
  useLogoUploadMutation,
  useUpdateBrokerMutation,
} from '../../api/brokers';
import { ApiError } from '../../api/client';
import { useAuth } from '../../app/auth';
import { designTokens } from '../../theme';

const PLAN_LABELS: Record<string, string> = {
  free: 'Prueba Gratis',
  independiente: 'Plan Independiente',
  pro: 'Plan Pro / Corredora',
  prepago: 'Pack Prepago',
};

export function BrokerProfilePage() {
  const { setBroker } = useAuth();
  const { data: broker, isLoading, isError, refetch } = useBrokerMeQuery();
  const updateMutation = useUpdateBrokerMutation();
  const logoUploadMutation = useLogoUploadMutation();

  const [fullName, setFullName] = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [taxRut, setTaxRut] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (broker) {
      setFullName(broker.full_name);
      setAgencyName(broker.agency_name ?? '');
      setWhatsappPhone(broker.whatsapp_phone);
      setTaxRut(broker.tax_rut ?? '');
      setRazonSocial(broker.razon_social ?? '');
      setLogoUrl(broker.logo_url);
      setBroker(broker);
    }
  }, [broker, setBroker]);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    try {
      const updated = await updateMutation.mutateAsync({
        full_name: fullName.trim(),
        agency_name: agencyName.trim() || null,
        whatsapp_phone: whatsappPhone.trim(),
        tax_rut: taxRut.trim(),
        razon_social: razonSocial.trim() || null,
        logo_url: logoUrl,
      });
      setBroker(updated);
      setFeedback({ type: 'success', text: 'Perfil actualizado correctamente.' });
    } catch (error) {
      const text =
        error instanceof ApiError
          ? error.message
          : 'No pudimos guardar los cambios de tu perfil.';
      setFeedback({ type: 'error', text });
    }
  };

  const handleLogoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFeedback(null);

    try {
      const presigned = await logoUploadMutation.mutateAsync(
        file.type || 'image/png',
      );
      await fetch(presigned.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type || 'image/png' },
        body: file,
      });
      setLogoUrl(presigned.logo_url);
      const updated = await updateMutation.mutateAsync({
        logo_url: presigned.logo_url,
      });
      setBroker(updated);
      setFeedback({
        type: 'success',
        text: 'Logo actualizado. Aparecerá en tus Fichas del Postulante.',
      });
    } catch (error) {
      const text =
        error instanceof ApiError
          ? error.message
          : 'No fue posible subir el logo.';
      setFeedback({ type: 'error', text });
    }
  };

  if (isLoading) {
    return (
      <Stack spacing={3} maxWidth="sm" aria-busy="true" aria-label="Cargando perfil">
        <Box>
          <Skeleton variant="text" width={220} height={34} />
          <Skeleton variant="text" width="90%" height={20} />
        </Box>
        <Skeleton variant="rounded" height={88} />
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={2} alignItems="center">
              <Skeleton variant="circular" width={56} height={56} />
              <Skeleton variant="rounded" width={140} height={34} />
            </Stack>
            <Skeleton variant="rounded" height={40} />
            <Skeleton variant="rounded" height={40} />
            <Skeleton variant="rounded" height={40} />
          </Stack>
        </Paper>
      </Stack>
    );
  }

  if (isError || !broker) {
    return (
      <Alert
        severity="error"
        action={
          <Button color="inherit" size="small" onClick={() => void refetch()}>
            Reintentar
          </Button>
        }
      >
        No pudimos cargar tu perfil de corredor. Intenta recargar la página.
      </Alert>
    );
  }

  return (
    <Stack spacing={3} maxWidth="sm">
      <Box>
        <Typography variant="h5" component="h1" sx={{ mb: 0.5 }}>
          Mi perfil y marca
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Estos datos aparecen en el encabezado de tus enlaces de postulación y en cada Ficha del Postulante enviada a propietarios.
        </Typography>
      </Box>

      <Paper
        variant="outlined"
        sx={{
          p: 2.5,
          bgcolor: designTokens.surfaceWhite,
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          justifyContent="space-between"
        >
          <Box>
            <Typography variant="caption" color="text.secondary">
              Plan actual
            </Typography>
            <Typography variant="h6">
              {PLAN_LABELS[broker.plan_tier] ?? broker.plan_tier}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip
              label={`${broker.credits_remaining} evaluaciones disponibles`}
              color={broker.credits_remaining > 0 ? 'success' : 'warning'}
              variant="outlined"
              sx={{ fontVariantNumeric: 'tabular-nums' }}
            />
            <Button
              component={RouterLink}
              to="/dashboard/planes"
              size="small"
              variant="text"
              startIcon={<CreditCardOutlinedIcon fontSize="small" />}
            >
              Ver planes
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack spacing={3}>
          {feedback ? (
            <Alert severity={feedback.type}>{feedback.text}</Alert>
          ) : null}

          <Stack direction="row" spacing={2} alignItems="center">
            <Avatar
              src={logoUrl ?? undefined}
              alt={fullName}
              sx={{
                width: 56,
                height: 56,
                bgcolor: designTokens.navy,
                color: '#FFFFFF',
                fontWeight: 700,
              }}
            >
              {fullName.slice(0, 1).toUpperCase()}
            </Avatar>
            <Box>
              <Button
                component="label"
                variant="outlined"
                size="small"
                startIcon={<UploadFileOutlinedIcon />}
                disabled={logoUploadMutation.isPending}
              >
                {logoUploadMutation.isPending ? 'Subiendo logo...' : 'Subir logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={handleLogoChange}
                />
              </Button>
              <Typography
                variant="caption"
                color="text.secondary"
                display="block"
                sx={{ mt: 0.5 }}
              >
                PNG, JPG o WebP para personalizar tu Ficha del Postulante.
              </Typography>
            </Box>
          </Stack>

          <Divider />

          <Box component="form" onSubmit={handleSave}>
            <Stack spacing={2}>
              <TextField
                label="Nombre completo"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                fullWidth
              />
              <TextField
                label="Nombre de corredora (opcional)"
                placeholder="Ej. Corredora Providencia"
                autoComplete="organization"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                fullWidth
              />
              <TextField
                label="Teléfono WhatsApp"
                placeholder="+56912345678"
                autoComplete="tel"
                inputProps={{ inputMode: 'tel' }}
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                required
                fullWidth
              />
              <Divider sx={{ my: 0.5 }} />
              <Typography variant="subtitle2" color="text.secondary">
                Datos tributarios de esta empresa (SII — opcional)
              </Typography>
              <TextField
                label="RUT empresa / corredor"
                placeholder="Ej. 76.123.456-7"
                value={taxRut}
                onChange={(e) => setTaxRut(e.target.value)}
                fullWidth
              />
              <TextField
                label="Razón social"
                placeholder="Ej. Corredora Providencia SpA"
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
                fullWidth
              />
              <Box sx={{ pt: 0.5 }}>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={updateMutation.isPending}
                >
                  {updateMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
                </Button>
              </Box>
            </Stack>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
