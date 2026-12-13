import { Link as RouterLink, Outlet } from 'react-router-dom';
import { Box, Container, Divider, Stack, Typography } from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { designTokens } from '../../theme';
import { UmbralLogo } from './UmbralLogo';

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
          py: 1.6,
          bgcolor: designTokens.navy,
          color: '#FFFFFF',
          borderBottom: `1px solid ${designTokens.navyBorder}`,
        }}
      >
        <Container maxWidth="md" sx={{ px: { xs: 2, sm: 3 } }}>
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            justifyContent="space-between"
          >
            <Box
              component={RouterLink}
              to="/calculadora"
              aria-label="Umbral"
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                textDecoration: 'none',
                borderRadius: 1,
                '&:focus-visible': {
                  outline: `2px solid ${designTokens.lightOnNavy}`,
                  outlineOffset: '3px',
                },
              }}
            >
              <UmbralLogo variant="inverse" height={22} />
            </Box>

            <Stack
              direction="row"
              spacing={0.6}
              alignItems="center"
              sx={{
                px: 1.1,
                py: 0.4,
                borderRadius: 1,
                bgcolor: 'rgba(255, 255, 255, 0.08)',
                border: `1px solid ${designTokens.navyBorder}`,
              }}
            >
              <LockOutlinedIcon sx={{ fontSize: 13, color: designTokens.onNavyMuted }} />
              <Typography
                variant="caption"
                sx={{ color: designTokens.onNavyMuted, fontWeight: 500 }}
              >
                Ley 21.719
              </Typography>
            </Stack>
          </Stack>
        </Container>
      </Box>

      <Container
        component="main"
        maxWidth="md"
        sx={{ flex: 1, py: { xs: 2.5, sm: 4 }, px: { xs: 2, sm: 3 } }}
      >
        <Outlet />
      </Container>

      <Box component="footer" sx={{ py: 2.5, mt: 'auto' }}>
        <Container maxWidth="md" sx={{ px: { xs: 2, sm: 3 } }}>
          <Divider sx={{ mb: 1.75 }} />
          <Stack direction="row" spacing={1} alignItems="center">
            <LockOutlinedIcon sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }} />
            <Typography variant="caption" color="text.secondary">
              Tus documentos se almacenan de forma privada y se eliminan automáticamente a los 30 días (Ley 21.719).
            </Typography>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}
