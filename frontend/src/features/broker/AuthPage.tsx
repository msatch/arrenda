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
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import {
  getGoogleOAuthStartUrl,
  useLoginMutation,
  useRegisterMutation,
} from '../../api/auth';
import { ApiError } from '../../api/client';
import { useAuth } from '../../app/auth';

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
        display: 'flex',
        alignItems: 'center',
        py: 6,
      }}
    >
      <Container maxWidth="xs">
        <Stack spacing={2.5} alignItems="center" sx={{ mb: 3 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <Box
              sx={{
                width: 34,
                height: 34,
                borderRadius: 1.5,
                bgcolor: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <VerifiedUserOutlinedIcon sx={{ fontSize: 20, color: '#FFFFFF' }} />
            </Box>
            <Typography variant="h6" fontWeight={700} color="secondary.main">
              Arrendatario Express
            </Typography>
          </Stack>
        </Stack>
        <Paper variant="outlined" sx={{ p: 4 }}>
          <Stack spacing={3}>
            <Box>
              <Typography variant="h5" component="h1" gutterBottom>
                {isRegister ? 'Crear cuenta de corredor' : 'Iniciar sesión'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {isRegister
                  ? 'Comienza con 3 evaluaciones gratuitas de postulantes en arriendo.'
                  : 'Ingresa a tu panel de Arrendatario Express.'}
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
  );
}
