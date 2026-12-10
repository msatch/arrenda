import { Link as RouterLink } from 'react-router-dom';
import { Button, Chip, Stack, Typography } from '@mui/material';
import { useHealthQuery } from '../../api/health';
import { PagePlaceholder } from '../../shared/components/PagePlaceholder';

export function DashboardPage() {
  const { data, isLoading, isError } = useHealthQuery();

  const apiStatusLabel = isLoading
    ? 'Verificando API...'
    : isError
      ? 'API no disponible'
      : `API: ${data?.status ?? 'ok'}`;

  return (
    <PagePlaceholder
      surfaceLabel="Corredor"
      title="Panel de propiedades en arriendo"
      description="Aquí gestionarás tus propiedades activas, el estado de cada postulante y el envío de la Ficha del Postulante a propietarios."
    >
      <Stack spacing={2} alignItems="flex-start">
        <Chip
          label={apiStatusLabel}
          size="small"
          color={isError ? 'warning' : 'default'}
          variant="outlined"
        />
        <Typography variant="body2" color="text.secondary">
          Crea tu primer enlace de postulación para recibir liquidaciones de sueldo, cotizaciones AFP y validar renta líquida automáticamente.
        </Typography>
        <Button component={RouterLink} to="/dashboard/properties/new" variant="contained">
          Crear propiedad en arriendo
        </Button>
      </Stack>
    </PagePlaceholder>
  );
}
