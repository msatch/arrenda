import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { formatClp } from '../../shared/utils/chile';
import { designTokens } from '../../theme';

const PLAN_TITLES: Record<string, string> = {
  independiente: 'Plan Independiente',
  pro: 'Plan Pro / Corredora',
  prepago: 'Pack Prepago',
};

export function CheckoutStatusPage() {
  const { provider = 'mercadopago', checkoutId = '' } = useParams<{
    provider: string;
    checkoutId: string;
  }>();
  const [searchParams] = useSearchParams();

  const planSlug = searchParams.get('plan') ?? 'independiente';
  const amountClp = Number(searchParams.get('amount') ?? '34900');
  const credits = Number(searchParams.get('credits') ?? '15');

  const providerLabel = provider.toLowerCase() === 'flow' ? 'Flow.cl' : 'Mercado Pago';
  const planLabel = PLAN_TITLES[planSlug] ?? 'Plan Umbral';

  return (
    <Stack spacing={3}>
      <Card variant="outlined" sx={{ overflow: 'hidden' }}>
        <Box sx={{ bgcolor: designTokens.navy, color: '#FFFFFF', px: 3, py: 2.5 }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
          >
            <Stack direction="row" spacing={1.25} alignItems="center">
              <VerifiedUserOutlinedIcon sx={{ color: designTokens.onNavyMuted }} />
              <Box>
                <Typography variant="subtitle1" fontWeight={700} color="#FFFFFF">
                  Resumen de orden · {providerLabel}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: designTokens.onNavyMuted, fontVariantNumeric: 'tabular-nums' }}
                >
                  Orden #{checkoutId.slice(0, 8)}
                </Typography>
              </Box>
            </Stack>
            <Chip
              size="small"
              label="Pendiente de confirmación"
              sx={{
                bgcolor: designTokens.onNavySubtle,
                color: '#FFFFFF',
                fontWeight: 600,
              }}
            />
          </Stack>
        </Box>

        <CardContent sx={{ p: 3 }}>
          <Stack spacing={2.5}>
            <Box
              sx={{
                p: 2.5,
                borderRadius: 1,
                bgcolor: designTokens.surfaceSubtle,
                border: `1px solid ${designTokens.border}`,
              }}
            >
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1.5}
              >
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Plan seleccionado
                  </Typography>
                  <Typography variant="h6" fontWeight={700}>
                    {planLabel}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    +{Number.isFinite(credits) ? credits : 15} evaluaciones completas de postulantes
                  </Typography>
                </Box>
                <Box textAlign={{ xs: 'left', sm: 'right' }}>
                  <Typography variant="caption" color="text.secondary">
                    Total en pesos chilenos
                  </Typography>
                  <Typography
                    variant="h5"
                    fontWeight={700}
                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {formatClp(Number.isFinite(amountClp) ? amountClp : 34900)} CLP
                  </Typography>
                </Box>
              </Stack>
            </Box>

            <Alert severity="info" icon={<LockOutlinedIcon />}>
              En cuanto {providerLabel} confirme el pago mediante webhook firmado (HMAC-SHA256),
              tus créditos se acreditarán automáticamente en tu cuenta sin duplicados.
            </Alert>

            <Divider />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="flex-end">
              <Button
                component={RouterLink}
                to="/dashboard/planes"
                variant="contained"
                startIcon={<ArrowBackIcon />}
              >
                Volver a Planes y Créditos
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
