import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Alert, Box, Button, Container, Stack, Typography } from '@mui/material';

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
        <Container maxWidth="sm" sx={{ py: 6 }}>
          <Stack spacing={2}>
            <Alert severity="error">
              <Typography variant="subtitle1" fontWeight={600}>
                Ocurrió un error inesperado
              </Typography>
              <Typography variant="body2">
                No pudimos mostrar esta vista. Intenta recargar la página para continuar.
              </Typography>
            </Alert>
            <Box>
              <Button variant="outlined" onClick={this.handleReset}>
                Reintentar
              </Button>
            </Box>
          </Stack>
        </Container>
      );
    }

    return this.props.children;
  }
}
