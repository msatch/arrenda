import { useParams } from 'react-router-dom';
import { PagePlaceholder } from '../../shared/components/PagePlaceholder';

export function PropertyDetailPage() {
  const { id } = useParams<{ id: string }>();

  return (
    <PagePlaceholder
      surfaceLabel="Corredor"
      title="Detalle de propiedad y postulantes"
      description="Revisa el pipeline de postulantes, alertas de verificación (liquidación de sueldo vs. cotizaciones AFP), comparación lado a lado y generación de Ficha del Postulante."
      routeParam={id ? `Propiedad: ${id}` : undefined}
    />
  );
}
