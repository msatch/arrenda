import { Link as RouterLink, Outlet } from 'react-router-dom';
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
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined';

export function BrokerLayout() {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="static" color="default" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar>
          <Container maxWidth="lg" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: { xs: 0 } }}>
            <Typography
              variant="h6"
              component={RouterLink}
              to="/dashboard"
              sx={{ textDecoration: 'none', color: 'inherit', fontWeight: 600 }}
            >
              Arrendatario Express
            </Typography>
            <Stack direction="row" spacing={1}>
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
