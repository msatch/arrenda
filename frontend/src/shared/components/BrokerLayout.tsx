import {
  Link as RouterLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  AppBar,
  Box,
  Button,
  Container,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import AddHomeOutlinedIcon from '@mui/icons-material/AddHomeOutlined';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import CreditCardOutlinedIcon from '@mui/icons-material/CreditCardOutlined';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { useAuth } from '../../app/auth';
import { designTokens } from '../../theme';

export function BrokerLayout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const isActive = (path: string) =>
    path === '/dashboard'
      ? location.pathname === '/dashboard'
      : location.pathname.startsWith(path);

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
      }}
    >
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: designTokens.navy,
          color: '#FFFFFF',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <Toolbar sx={{ minHeight: { xs: 60, sm: 64 } }}>
          <Container
            maxWidth="lg"
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              px: { xs: 0 },
              gap: 2,
              flexWrap: 'wrap',
            }}
          >
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              component={RouterLink}
              to="/dashboard"
              sx={{ textDecoration: 'none', color: '#FFFFFF' }}
            >
              <Box
                sx={{
                  width: 30,
                  height: 30,
                  borderRadius: 1.5,
                  bgcolor: 'primary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <VerifiedUserOutlinedIcon sx={{ fontSize: 18, color: '#FFFFFF' }} />
              </Box>
              <Typography
                variant="subtitle1"
                sx={{ fontWeight: 700, letterSpacing: '-0.015em', color: '#FFFFFF' }}
              >
                Arrendatario Express
              </Typography>
            </Stack>

            <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
              <Button
                component={RouterLink}
                to="/dashboard"
                startIcon={<DashboardOutlinedIcon />}
                size="small"
                sx={{
                  color: isActive('/dashboard') ? '#FFFFFF' : 'rgba(255,255,255,0.78)',
                  bgcolor: isActive('/dashboard')
                    ? 'rgba(255,255,255,0.12)'
                    : 'transparent',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.16)', color: '#FFFFFF' },
                }}
              >
                Propiedades
              </Button>
              <Button
                component={RouterLink}
                to="/dashboard/properties/new"
                startIcon={<AddHomeOutlinedIcon />}
                variant="contained"
                color="primary"
                size="small"
              >
                Nuevo arriendo
              </Button>
              <Button
                component={RouterLink}
                to="/dashboard/planes"
                startIcon={<CreditCardOutlinedIcon />}
                size="small"
                sx={{
                  color: isActive('/dashboard/planes')
                    ? '#FFFFFF'
                    : 'rgba(255,255,255,0.78)',
                  bgcolor: isActive('/dashboard/planes')
                    ? 'rgba(255,255,255,0.12)'
                    : 'transparent',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.16)', color: '#FFFFFF' },
                }}
              >
                Planes y Créditos
              </Button>
              <Button
                component={RouterLink}
                to="/calculadora"
                startIcon={<CalculateOutlinedIcon />}
                size="small"
                sx={{
                  color: 'rgba(255,255,255,0.78)',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.12)', color: '#FFFFFF' },
                }}
              >
                Calculadora 3x
              </Button>
              <Button
                component={RouterLink}
                to="/dashboard/perfil"
                startIcon={<PersonOutlineIcon />}
                size="small"
                sx={{
                  color: isActive('/dashboard/perfil')
                    ? '#FFFFFF'
                    : 'rgba(255,255,255,0.78)',
                  bgcolor: isActive('/dashboard/perfil')
                    ? 'rgba(255,255,255,0.12)'
                    : 'transparent',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.16)', color: '#FFFFFF' },
                }}
              >
                Mi perfil
              </Button>
              <Button
                onClick={handleLogout}
                startIcon={<LogoutOutlinedIcon />}
                size="small"
                sx={{
                  color: 'rgba(255,255,255,0.72)',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.12)', color: '#FFFFFF' },
                }}
              >
                Salir
              </Button>
            </Stack>
          </Container>
        </Toolbar>
      </AppBar>

      <Container component="main" maxWidth="lg" sx={{ flex: 1, py: { xs: 3, sm: 4 } }}>
        <Outlet />
      </Container>
    </Box>
  );
}
