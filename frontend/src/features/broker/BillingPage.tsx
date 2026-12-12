import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid2 as Grid,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import {
  useBillingSummaryQuery,
  useCreateCheckoutMutation,
} from '../../api/billing';
import { ApiError } from '../../api/client';
import type {
  BillingProvider,
  CreateCheckoutResponse,
  PlanOffer,
  PlanTier,
} from '../../shared/types/domain';
import { formatClp } from '../../shared/utils/chile';

const DEFAULT_PLANS: PlanOffer[] = [
  {
    plan_tier: 'free',
    name: 'Prueba Gratis',
    price_clp: 0,
    billing_period: 'Sin tarjeta',
    credits: 3,
    description:
      'Prueba la plataforma en un arriendo real y envía hasta 3 Fichas del Postulante sin costo.',
  },
  {
    plan_tier: 'independiente',
    name: 'Plan Independiente',
    price_clp: 34900,
    billing_period: 'mensual',
    credits: 15,
    description:
      'Enlaces de arriendo ilimitados, 15 evaluaciones completas al mes y marca del corredor en cada Ficha.',
  },
  {
    plan_tier: 'pro',
    name: 'Plan Pro / Corredora',
    price_clp: 69900,
    billing_period: 'mensual',
    credits: 50,
    description:
      '50 evaluaciones al mes, comparación lado a lado, carpeta de respaldos y marca propia sin marca de agua.',
  },
  {
    plan_tier: 'prepago',
    name: 'Pack Prepago',
    price_clp: 19900,
    billing_period: 'pago único (6 meses)',
    credits: 5,
    description:
      '5 evaluaciones completas válidas por 6 meses para corredores con menor volumen mensual.',
  },
];

const PLAN_LABELS: Record<PlanTier, string> = {
  free: 'Prueba Gratis',
  independiente: 'Plan Independiente',
  pro: 'Plan Pro / Corredora',
  prepago: 'Pack Prepago',
};

export function BillingPage() {
  const { data, isLoading, isError } = useBillingSummaryQuery();
  const checkoutMutation = useCreateCheckoutMutation();

  const [provider, setProvider] = useState<BillingProvider>('mercadopago');
  const [checkoutResult, setCheckoutResult] =
    useState<CreateCheckoutResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const plans = data?.plans && data.plans.length > 0 ? data.plans : DEFAULT_PLANS;

  const handleCheckout = async (planTier: Exclude<PlanTier, 'free'>) => {
    setErrorMessage(null);
    setCheckoutResult(null);
    try {
      const response = await checkoutMutation.mutateAsync({
        plan_tier: planTier,
        provider,
      });
      setCheckoutResult(response);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'No pudimos iniciar el pago. Intenta nuevamente.',
      );
    }
  };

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
        No pudimos cargar tu información de planes y créditos. Intenta recargar la página.
      </Alert>
    );
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5" component="h1" gutterBottom>
          Planes y créditos de evaluación
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Cada Ficha del Postulante generada descuenta 1 crédito. Elige el plan que mejor se ajuste a tu volumen de arriendos.
        </Typography>
      </Box>

      <Paper
        variant="outlined"
        sx={{
          p: 3,
          bgcolor: '#0F172A',
          color: '#FFFFFF',
          borderColor: '#0F172A',
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
        >
          <Box>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.72)' }}>
              Plan actual
            </Typography>
            <Typography variant="h6" sx={{ color: '#FFFFFF', fontWeight: 700 }}>
              {PLAN_LABELS[data.plan_tier] ?? data.plan_tier}
            </Typography>
          </Box>
          <Chip
            label={`${data.credits_remaining} evaluaciones disponibles`}
            color={data.credits_remaining > 0 ? 'success' : 'warning'}
            sx={{ fontWeight: 700 }}
          />
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2.5 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          justifyContent="space-between"
        >
          <Box>
            <Typography variant="subtitle2">Medio de pago en Chile</Typography>
            <Typography variant="body2" color="text.secondary">
              Selecciona tu pasarela preferida para activar tu plan o recargar créditos en CLP.
            </Typography>
          </Box>
          <ToggleButtonGroup
            value={provider}
            exclusive
            size="small"
            aria-label="Pasarela de pago"
            onChange={(_e, val: BillingProvider | null) => {
              if (val) setProvider(val);
            }}
          >
            <ToggleButton value="mercadopago">Mercado Pago</ToggleButton>
            <ToggleButton value="flow">Flow.cl</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Paper>

      {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

      {checkoutResult ? (
        <Alert
          severity="success"
          action={
            <Button
              color="inherit"
              size="small"
              component="a"
              href={checkoutResult.checkout_url}
              target="_blank"
              rel="noopener noreferrer"
              endIcon={<OpenInNewIcon />}
            >
              Ir a pagar
            </Button>
          }
        >
          Orden creada ({checkoutResult.provider === 'mercadopago' ? 'Mercado Pago' : 'Flow.cl'}) por{' '}
          {formatClp(checkoutResult.amount_clp)} CLP (+{checkoutResult.credits_to_grant} evaluaciones).
        </Alert>
      ) : null}

      <Grid container spacing={2.5}>
        {plans.map((plan) => {
          const isCurrent = data.plan_tier === plan.plan_tier;
          const isFree = plan.plan_tier === 'free';

          return (
            <Grid key={plan.plan_tier} size={{ xs: 12, sm: 6, md: 3 }}>
              <Paper
                variant="outlined"
                sx={{
                  p: 2.5,
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <Stack spacing={1.5}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                    <Typography variant="subtitle1" fontWeight={600}>
                      {plan.name}
                    </Typography>
                    {isCurrent ? (
                      <Chip label="Actual" size="small" variant="outlined" />
                    ) : null}
                  </Stack>

                  <Box sx={{ fontVariantNumeric: 'tabular-nums' }}>
                    <Typography variant="h5" fontWeight={600}>
                      {plan.price_clp === 0
                        ? 'Gratis'
                        : `${formatClp(plan.price_clp)} CLP`}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {plan.billing_period} · {plan.credits} evaluaciones
                    </Typography>
                  </Box>

                  <Typography variant="body2" color="text.secondary">
                    {plan.description}
                  </Typography>
                </Stack>

                <Box sx={{ pt: 2.5 }}>
                  {isFree ? (
                    <Button variant="outlined" fullWidth disabled>
                      Incluido al registrarte
                    </Button>
                  ) : (
                    <Button
                      variant={isCurrent ? 'outlined' : 'contained'}
                      fullWidth
                      disabled={checkoutMutation.isPending}
                      onClick={() =>
                        void handleCheckout(
                          plan.plan_tier as Exclude<PlanTier, 'free'>,
                        )
                      }
                    >
                      {checkoutMutation.isPending
                        ? 'Iniciando pago...'
                        : `Elegir ${plan.name}`}
                    </Button>
                  )}
                </Box>
              </Paper>
            </Grid>
          );
        })}
      </Grid>
    </Stack>
  );
}
