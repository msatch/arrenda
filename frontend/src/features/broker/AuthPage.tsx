import { useState, type FormEvent } from 'react';
import {
  Link as RouterLink,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Container,
  Divider,
  Link,
  Paper,
  Stack,
  SvgIcon,
  TextField,
  Typography,
} from '@mui/material';
import {
  getGoogleOAuthStartUrl,
  useLoginMutation,
  useRegisterMutation,
} from '../../api/auth';
import { ApiError } from '../../api/client';
import { useAuth } from '../../app/auth';
import { UmbralLogo } from '../../shared/components/UmbralLogo';
import { designTokens } from '../../theme';

export interface AuthPageProps {
  mode: 'login' | 'register';
}

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  cancelled: 'Inicio de sesión con Google cancelado.',
  not_configured:
    'El inicio de sesión con Google aún no está configurado en este entorno. Ingresa con tu correo y contraseña.',
  account_exists_password:
    'Ya existe una cuenta registrada con ese correo y contraseña. Inicia sesión con tu contraseña.',
  invalid_state:
    'La solicitud de acceso con Google expiró o no pudo verificarse por seguridad. Intenta nuevamente.',
  expired_state: 'La sesión de autorización con Google expiró. Intenta nuevamente.',
  verification_failed:
    'No fue posible verificar tu identidad con Google. Intenta nuevamente.',
  invalid_request: 'Respuesta incompleta desde Google. Intenta nuevamente.',
  provider_error: 'Google rechazó la autorización. Intenta nuevamente.',
  server_error: 'Error interno al vincular tu cuenta de Google. Intenta nuevamente.',
};

function GoogleMarkIcon() {
  return (
    <SvgIcon sx={{ fontSize: 18 }} viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </SvgIcon>
  );
}

export function AuthPage({ mode }: AuthPageProps) {
  const isRegister = mode === 'register';
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { setSession } = useAuth();

  const loginMutation = useLoginMutation();
  const registerMutation = useRegisterMutation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('+569');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const from =
    (location.state as { from?: string } | null)?.from ?? '/dashboard';

  const oauthErrorCode = searchParams.get('oauth_error');
  const oauthBannerMessage = oauthErrorCode
    ? (OAUTH_ERROR_MESSAGES[oauthErrorCode] ??
      'No fue posible iniciar sesión con Google. Intenta nuevamente.')
    : null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    try {
      const response = isRegister
        ? await registerMutation.mutateAsync({
            email: email.trim(),
            password,
            full_name: fullName.trim(),
            agency_name: agencyName.trim() || null,
            whatsapp_phone: whatsappPhone.trim(),
          })
        : await loginMutation.mutateAsync({
            email: email.trim(),
            password,
          });

      setSession(response.access_token, response.broker);
      navigate(from, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('No fue posible iniciar sesión. Intenta nuevamente.');
      }
    }
  };

  const isPending = loginMutation.isPending || registerMutation.isPending;
  const activeAlertMessage = errorMessage ?? oauthBannerMessage;

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1.05fr)' },
      }}
    >
      {/* Desktop Umbral Brand Cover Panel (Umbral.pdf p.1) */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          bgcolor: designTokens.navy,
          color: '#FFFFFF',
          p: { md: 5, lg: 7 },
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Box sx={{ position: 'relative', zIndex: 1 }}>
          <UmbralLogo variant="inverse" height={30} />
          <Typography
            variant="caption"
            sx={{
              display: 'block',
              mt: 4,
              color: designTokens.lightOnNavy,
              fontWeight: 600,
              letterSpacing: '0.06em',
            }}
          >
            POSTULACIONES DE ARRIENDO / CHILE
          </Typography>
          <Typography
            variant="h2"
            component="p"
            sx={{
              mt: 1.5,
              color: '#FFFFFF',
              maxWidth: 420,
              fontSize: { md: '2rem', lg: '2.35rem' },
              lineHeight: 1.15,
            }}
          >
            Del primer mensaje a la ficha del postulante.
          </Typography>
          <Typography
            variant="body1"
            sx={{
              mt: 2.5,
              color: designTokens.onNavyMuted,
              maxWidth: 400,
              lineHeight: 1.6,
            }}
          >
            Comparte un enlace por WhatsApp, revisa los antecedentes y presenta cada postulación al
            propietario con la marca de tu corredora.
          </Typography>
        </Box>

        {/* Concentric Umbral Arch Artwork (from portada.png) */}
        <Box
          aria-hidden="true"
          sx={{
            position: 'relative',
            zIndex: 0,
            mt: 4,
            mb: -7,
            mx: 'auto',
            width: '100%',
            maxWidth: 320,
            lineHeight: 0,
          }}
        >
          <svg
            viewBox="0 0 320 260"
            width="320"
            height="260"
            style={{ width: '100%', height: 'auto', display: 'block' }}
          >
            <path d="M10 260V150C10 67 77 0 160 0S310 67 310 150V260Z" fill="#20316A" />
            <path d="M40 260V155C40 88 94 34 160 34S280 88 280 155V260Z" fill="#304CB2" />
            <path d="M70 260V160C70 110 110 70 160 70S250 110 250 160V260Z" fill="#6B86DF" />
            <path d="M100 260V165C100 132 127 105 160 105S220 132 220 165V260Z" fill="#B6C7F7" />
            <path d="M124 260V172C124 152 140 136 160 136S196 152 196 172V260Z" fill="#F8F6F0" />
            <path d="M132 184L188 164V260H132Z" fill="#FFC565" />
          </svg>
        </Box>
      </Box>

      {/* Form Column */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          py: { xs: 5, md: 6 },
          px: { xs: 2, sm: 3 },
        }}
      >
        <Container maxWidth="xs" disableGutters>
          <Stack
            spacing={1}
            alignItems="center"
            sx={{ mb: 3, display: { xs: 'flex', md: 'none' } }}
          >
            <UmbralLogo variant="default" height={28} />
          </Stack>
          <Paper variant="outlined" sx={{ p: { xs: 3, sm: 4 } }}>
            <Stack spacing={3}>
              <Box>
                <Typography variant="h5" component="h1" gutterBottom>
                  {isRegister ? 'Crear cuenta de corredor' : 'Iniciar sesión'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {isRegister
                    ? 'Comienza con 3 evaluaciones gratuitas de postulantes en arriendo.'
                    : 'Ingresa a tu panel de Umbral.'}
                </Typography>
              </Box>

            {activeAlertMessage ? (
              <Alert severity={oauthErrorCode === 'cancelled' ? 'info' : 'error'}>
                {activeAlertMessage}
              </Alert>
            ) : null}

            <Button
              component="a"
              href={getGoogleOAuthStartUrl(from)}
              variant="outlined"
              size="large"
              fullWidth
              disabled={isPending}
              startIcon={<GoogleMarkIcon />}
              sx={{
                bgcolor: 'background.paper',
                borderColor: 'divider',
                color: 'text.primary',
                fontWeight: 600,
                textTransform: 'none',
                '&:hover': {
                  bgcolor: 'action.hover',
                  borderColor: 'text.secondary',
                },
              }}
            >
              Continuar con Google
            </Button>

            <Divider>
              <Typography variant="caption" color="text.secondary">
                o continúa con tu correo
              </Typography>
            </Divider>

            <Box component="form" onSubmit={handleSubmit}>
              <Stack spacing={2}>
                {isRegister ? (
                  <>
                    <TextField
                      label="Nombre completo"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      fullWidth
                    />
                    <TextField
                      label="Corredora (opcional)"
                      placeholder="Ej. Corredora Providencia"
                      value={agencyName}
                      onChange={(e) => setAgencyName(e.target.value)}
                      fullWidth
                    />
                    <TextField
                      label="WhatsApp"
                      placeholder="+56912345678"
                      value={whatsappPhone}
                      onChange={(e) => setWhatsappPhone(e.target.value)}
                      required
                      fullWidth
                    />
                  </>
                ) : null}

                <TextField
                  label="Correo electrónico"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  fullWidth
                />
                <TextField
                  label="Contraseña"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  fullWidth
                />

                <Button
                  type="submit"
                  variant="contained"
                  size="large"
                  disabled={isPending}
                  fullWidth
                >
                  {isPending
                    ? 'Procesando...'
                    : isRegister
                      ? 'Registrarme'
                      : 'Ingresar'}
                </Button>
              </Stack>
            </Box>

            <Typography variant="body2" color="text.secondary" textAlign="center">
              {isRegister ? (
                <>
                  ¿Ya tienes cuenta?{' '}
                  <Link component={RouterLink} to="/login">
                    Iniciar sesión
                  </Link>
                </>
              ) : (
                <>
                  ¿Aún no tienes cuenta?{' '}
                  <Link component={RouterLink} to="/register">
                    Crear cuenta gratis
                  </Link>
                </>
              )}
              </Typography>
            </Stack>
          </Paper>
        </Container>
      </Box>
    </Box>
  );
}
