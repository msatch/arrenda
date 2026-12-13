import { useState } from 'react';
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
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import AddHomeOutlinedIcon from '@mui/icons-material/AddHomeOutlined';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined';
import CreditCardOutlinedIcon from '@mui/icons-material/CreditCardOutlined';
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import MenuOutlinedIcon from '@mui/icons-material/MenuOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import { useAuth } from '../../app/auth';
import { designTokens } from '../../theme';
import { UmbralLogo } from './UmbralLogo';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';

export function BrokerLayout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    setMobileMenuOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  const isActive = (path: string) =>
    path === '/dashboard'
      ? location.pathname === '/dashboard' ||
        (location.pathname.startsWith('/dashboard/properties/') &&
          location.pathname !== '/dashboard/properties/new') ||
        location.pathname.startsWith('/dashboard/applications/')
      : location.pathname.startsWith(path);

  const navItems = [
    {
      label: 'Propiedades',
      to: '/dashboard',
      icon: <DashboardOutlinedIcon fontSize="small" />,
      active: isActive('/dashboard'),
    },
    {
      label: 'Equipo',
      to: '/dashboard/equipo',
      icon: <GroupOutlinedIcon fontSize="small" />,
      active: isActive('/dashboard/equipo'),
    },
    {
      label: 'Planes y Créditos',
      to: '/dashboard/planes',
      icon: <CreditCardOutlinedIcon fontSize="small" />,
      active: isActive('/dashboard/planes'),
    },
    {
      label: 'Calculadora 3x',
      to: '/calculadora',
      icon: <CalculateOutlinedIcon fontSize="small" />,
      active: false,
    },
    {
      label: 'Mi perfil',
      to: '/dashboard/perfil',
      icon: <PersonOutlineIcon fontSize="small" />,
      active: isActive('/dashboard/perfil'),
    },
  ];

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
          borderBottom: `1px solid ${designTokens.navyBorder}`,
        }}
      >
        <Toolbar sx={{ minHeight: { xs: 58, md: 64 }, px: { xs: 2, sm: 3 } }}>
          <Container
            maxWidth="lg"
            disableGutters
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
            }}
          >
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
              <Box
                component={RouterLink}
                to="/dashboard"
                aria-label="Umbral, ir al panel de propiedades"
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  textDecoration: 'none',
                  borderRadius: 1,
                  py: 0.5,
                  '&:focus-visible': {
                    outline: `2px solid ${designTokens.lightOnNavy}`,
                    outlineOffset: '3px',
                  },
                }}
              >
                <UmbralLogo variant="inverse" height={24} />
              </Box>

              <Box sx={{ display: { xs: 'none', md: 'block' } }}>
                <WorkspaceSwitcher />
              </Box>
            </Stack>

            {/* Desktop navigation */}
            <Stack
              direction="row"
              spacing={0.75}
              alignItems="center"
              sx={{ display: { xs: 'none', md: 'flex' } }}
            >
              {navItems.map((item) => (
                <Button
                  key={item.to}
                  component={RouterLink}
                  to={item.to}
                  startIcon={item.icon}
                  size="small"
                  sx={{
                    color: item.active ? '#FFFFFF' : designTokens.onNavyMuted,
                    bgcolor: item.active ? designTokens.onNavySubtle : 'transparent',
                    '&:hover': {
                      bgcolor: 'rgba(255, 255, 255, 0.16)',
                      color: '#FFFFFF',
                    },
                  }}
                >
                  {item.label}
                </Button>
              ))}

              <Divider
                orientation="vertical"
                flexItem
                sx={{ borderColor: designTokens.navyBorder, mx: 0.5, my: 0.75 }}
              />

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
                onClick={handleLogout}
                startIcon={<LogoutOutlinedIcon />}
                size="small"
                sx={{
                  color: designTokens.onNavyMuted,
                  '&:hover': {
                    bgcolor: 'rgba(255, 255, 255, 0.12)',
                    color: '#FFFFFF',
                  },
                }}
              >
                Salir
              </Button>
            </Stack>

            {/* Mobile compact actions + menu trigger */}
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{ display: { xs: 'flex', md: 'none' } }}
            >
              <Button
                component={RouterLink}
                to="/dashboard/properties/new"
                variant="contained"
                color="primary"
                size="small"
                startIcon={<AddHomeOutlinedIcon />}
                sx={{ whiteSpace: 'nowrap' }}
              >
                Nuevo
              </Button>
              <IconButton
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menú de navegación"
                sx={{
                  color: '#FFFFFF',
                  border: `1px solid ${designTokens.navyBorder}`,
                  width: 38,
                  height: 38,
                }}
              >
                <MenuOutlinedIcon fontSize="small" />
              </IconButton>
            </Stack>
          </Container>
        </Toolbar>
      </AppBar>

      <Drawer
        anchor="right"
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        PaperProps={{
          sx: {
            width: 280,
            bgcolor: designTokens.navy,
            color: '#FFFFFF',
            borderLeft: `1px solid ${designTokens.navyBorder}`,
          },
        }}
      >
        <Stack sx={{ height: '100%', justifyContent: 'space-between', p: 2 }}>
          <Box>
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              sx={{ pb: 1.5 }}
            >
              <Typography variant="subtitle2" sx={{ color: '#FFFFFF', fontWeight: 700 }}>
                Navegación
              </Typography>
              <IconButton
                size="small"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                sx={{ color: designTokens.onNavyMuted }}
              >
                <CloseOutlinedIcon fontSize="small" />
              </IconButton>
            </Stack>
            <Divider sx={{ borderColor: designTokens.navyBorder, mb: 1.5 }} />

            <Box sx={{ mb: 1.5 }}>
              <WorkspaceSwitcher fullWidth onSelect={() => setMobileMenuOpen(false)} />
            </Box>

            <Button
              component={RouterLink}
              to="/dashboard/properties/new"
              onClick={() => setMobileMenuOpen(false)}
              variant="contained"
              color="primary"
              startIcon={<AddHomeOutlinedIcon />}
              fullWidth
              sx={{ mb: 1.5, minHeight: 42 }}
            >
              Nuevo arriendo
            </Button>

            <List disablePadding>
              {navItems.map((item) => (
                <ListItemButton
                  key={item.to}
                  component={RouterLink}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  selected={item.active}
                  sx={{
                    mb: 0.5,
                    minHeight: 44,
                    color: item.active ? '#FFFFFF' : designTokens.onNavyMuted,
                    '&.Mui-selected': {
                      bgcolor: designTokens.onNavySubtle,
                      color: '#FFFFFF',
                      '&:hover': { bgcolor: 'rgba(255,255,255,0.2)' },
                    },
                    '&:hover': {
                      bgcolor: 'rgba(255,255,255,0.08)',
                      color: '#FFFFFF',
                    },
                  }}
                >
                  <ListItemIcon sx={{ minWidth: 34, color: 'inherit' }}>
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: 600 }}
                  />
                </ListItemButton>
              ))}
            </List>
          </Box>

          <Box>
            <Divider sx={{ borderColor: designTokens.navyBorder, mb: 1.5 }} />
            <Button
              onClick={handleLogout}
              startIcon={<LogoutOutlinedIcon />}
              fullWidth
              sx={{
                justifyContent: 'flex-start',
                minHeight: 42,
                px: 1.5,
                color: designTokens.onNavyMuted,
                '&:hover': {
                  bgcolor: 'rgba(255,255,255,0.1)',
                  color: '#FFFFFF',
                },
              }}
            >
              Cerrar sesión
            </Button>
          </Box>
        </Stack>
      </Drawer>

      <Container
        component="main"
        maxWidth="lg"
        sx={{ flex: 1, py: { xs: 2.5, sm: 4 }, px: { xs: 2, sm: 3 } }}
      >
        <Outlet />
      </Container>

      <Box component="footer" sx={{ py: 2.25, mt: 'auto' }}>
        <Container maxWidth="lg" sx={{ px: { xs: 2, sm: 3 } }}>
          <Divider sx={{ mb: 1.75 }} />
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
          >
            <Stack direction="row" spacing={0.75} alignItems="center">
              <LockOutlinedIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
              <Typography variant="caption" color="text.secondary">
                Privacidad por defecto (Ley 21.719) · Retención automática de respaldos por 30 días.
              </Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              Umbral Chile
            </Typography>
          </Stack>
        </Container>
      </Box>
    </Box>
  );
}
