import { Link as RouterLink, Outlet, useNavigate } from 'react-router-dom';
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
import { useAuth } from '../../app/auth';

export function BrokerLayout() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar
        position="static"
        color="default"
        elevation={0}
        sx={{ borderBottom: 1, borderColor: 'divider' }}
      >
        <Toolbar>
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
            <Typography
              variant="h6"
              component={RouterLink}
              to="/dashboard"
              sx={{ textDecoration: 'none', color: 'inherit', fontWeight: 600 }}
            >
              Arrendatario Express
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <Button
                component={RouterLink}
                to="/dashboard"
                startIcon={<DashboardOutlinedIcon />}
                color="inherit"
                size="small"
              >
                Propiedades
              </Button>
              <Button
                component={RouterLink}
                to="/dashboard/properties/new"
                startIcon={<AddHomeOutlinedIcon />}
                variant="outlined"
                size="small"
              >
                Nuevo arriendo
              </Button>
              <Button
                component={RouterLink}
                to="/dashboard/planes"
                startIcon={<CreditCardOutlinedIcon />}
                color="inherit"
                size="small"
              >
                Planes y Créditos
              </Button>
              <Button
                component={RouterLink}
                to="/calculadora"
                startIcon={<CalculateOutlinedIcon />}
                color="inherit"
                size="small"
              >
                Calculadora 3x
              </Button>
              <Button
                component={RouterLink}
                to="/dashboard/perfil"
                startIcon={<PersonOutlineIcon />}
                color="inherit"
                size="small"
              >
                Mi perfil
              </Button>
              <Button
                onClick={handleLogout}
                startIcon={<LogoutOutlinedIcon />}
                color="inherit"
                size="small"
              >
                Salir
              </Button>
            </Stack>
          </Container>
        </Toolbar>
      </AppBar>

      <Container component="main" maxWidth="lg" sx={{ flex: 1, py: 4 }}>
        <Outlet />
      </Container>
    </Box>
  );
}
