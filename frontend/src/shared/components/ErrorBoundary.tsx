import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Alert, Button, Container, Paper, Stack, Typography } from '@mui/material';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Unhandled UI error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <Container maxWidth="sm" sx={{ py: 8 }}>
          <Paper variant="outlined" sx={{ p: 3.5 }}>
            <Stack spacing={2.5}>
              <Alert severity="error">
                <Typography variant="subtitle1" fontWeight={600}>
                  Ocurrió un error inesperado
                </Typography>
                <Typography variant="body2">
                  No pudimos mostrar esta vista. Intenta recargar la página para continuar.
                </Typography>
              </Alert>
              <Stack direction="row" spacing={1.5}>
                <Button variant="contained" onClick={this.handleReset}>
                  Reintentar
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => {
                    window.location.assign('/dashboard');
                  }}
                >
                  Ir al panel principal
                </Button>
              </Stack>
            </Stack>
          </Paper>
        </Container>
      );
    }

    return this.props.children;
  }
}
