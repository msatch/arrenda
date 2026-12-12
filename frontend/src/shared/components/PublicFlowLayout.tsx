import { Outlet } from 'react-router-dom';
import { Box, Container, Divider, Stack, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { designTokens } from '../../theme';

export function PublicFlowLayout() {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
      }}
    >
      <Box
        component="header"
        sx={{
          py: 1.75,
          bgcolor: designTokens.navy,
          color: '#FFFFFF',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <Container maxWidth="md">
          <Stack direction="row" spacing={1} alignItems="center">
            <Box
              sx={{
                width: 26,
                height: 26,
                borderRadius: 1.25,
                bgcolor: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <VerifiedUserOutlinedIcon sx={{ fontSize: 16, color: '#FFFFFF' }} />
            </Box>
            <Typography variant="subtitle1" fontWeight={700} color="#FFFFFF">
              Arrendatario Express
            </Typography>
          </Stack>
        </Container>
      </Box>

      <Container component="main" maxWidth="md" sx={{ flex: 1, py: { xs: 3, sm: 4 } }}>
        <Outlet />
      </Container>

      <Box component="footer" sx={{ py: 2.5 }}>
        <Container maxWidth="md">
          <Divider sx={{ mb: 2 }} />
          <Stack direction="row" spacing={1} alignItems="center">
            <LockOutlinedIcon sx={{ fontSize: 15, color: 'text.secondary' }} />
            <Typography variant="caption" color="text.secondary">
              Tus documentos se almacenan de forma privada y se eliminan automáticamente a los 30 días (Ley 21.719).
            </Typography>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}
