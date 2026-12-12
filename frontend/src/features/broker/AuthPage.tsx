import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Container,
  Link,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { useLoginMutation, useRegisterMutation } from '../../api/auth';
import { ApiError } from '../../api/client';
import { useAuth } from '../../app/auth';

export interface AuthPageProps {
  mode: 'login' | 'register';
}

export function AuthPage({ mode }: AuthPageProps) {
  const isRegister = mode === 'register';
  const navigate = useNavigate();
  const location = useLocation();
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

          {errorMessage ? <Alert severity="error">{errorMessage}</Alert> : null}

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
