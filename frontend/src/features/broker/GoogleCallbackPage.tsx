import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { exchangeGoogleTicket } from '../../api/auth';
import { ApiError } from '../../api/client';
import { useAuth } from '../../app/auth';

export function GoogleCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const submittedTicketRef = useRef<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ticket = searchParams.get('ticket')?.trim() ?? '';

  useEffect(() => {
    if (!ticket) {
      setErrorMessage('No recibimos un código de verificación válido desde Google.');
      return;
    }

    // Guard against React 18 StrictMode double-effect execution on single-use tickets
    if (submittedTicketRef.current === ticket) {
      return;
    }
    submittedTicketRef.current = ticket;

    let active = true;
    exchangeGoogleTicket(ticket)
      .then((res) => {
        if (!active) return;
        setSession(res.access_token, res.broker);
        const target =
          res.return_to && res.return_to.startsWith('/') && !res.return_to.startsWith('//')
            ? res.return_to
            : '/dashboard';
        navigate(target, { replace: true });
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
        } else {
          setErrorMessage('No fue posible completar el inicio de sesión con Google.');
        }
      });

    return () => {
      active = false;
    };
  }, [ticket, navigate, setSession]);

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
        <Paper variant="outlined" sx={{ p: 4 }}>
          {errorMessage ? (
            <Stack spacing={2.5}>
              <Typography variant="h6" component="h1">
                Error al iniciar sesión con Google
              </Typography>
              <Alert severity="error">{errorMessage}</Alert>
              <Button
                component={RouterLink}
                to="/login"
                variant="contained"
                fullWidth
              >
                Volver a iniciar sesión
              </Button>
            </Stack>
          ) : (
            <Stack spacing={2.5} alignItems="center" sx={{ py: 2 }}>
              <CircularProgress size={32} />
              <Typography variant="subtitle1" fontWeight={600}>
                Verificando tu cuenta de Google...
              </Typography>
              <Typography variant="body2" color="text.secondary" textAlign="center">
                Estamos validando tus credenciales de forma segura.
              </Typography>
            </Stack>
          )}
        </Paper>
      </Container>
    </Box>
  );
}
