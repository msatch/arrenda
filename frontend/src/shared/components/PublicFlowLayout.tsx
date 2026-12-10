import { Outlet } from 'react-router-dom';
import { Box, Container, Divider, Typography } from '@mui/material';

export function PublicFlowLayout() {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Box component="header" sx={{ py: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Container maxWidth="sm">
          <Typography variant="subtitle1" fontWeight={600}>
            Arrendatario Express
          </Typography>
        </Container>
      </Box>

      <Container component="main" maxWidth="sm" sx={{ flex: 1, py: 4 }}>
        <Outlet />
      </Container>

      <Box component="footer" sx={{ py: 2 }}>
        <Container maxWidth="sm">
          <Divider sx={{ mb: 2 }} />
          <Typography variant="caption" color="text.secondary" display="block">
            Tus documentos se almacenan de forma privada y se eliminan automáticamente a los 30 días.
          </Typography>
        </Container>
      </Box>
    </Box>
  );
}
