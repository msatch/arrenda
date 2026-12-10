import { useParams } from 'react-router-dom';
import { PagePlaceholder } from '../../shared/components/PagePlaceholder';

export function FichaViewPage() {
  const { shareToken } = useParams<{ shareToken: string }>();

  return (
    <PagePlaceholder
      surfaceLabel="Propietario"
      title="Ficha del Postulante"
      description="Resumen ejecutivo de renta líquida verificada, estabilidad laboral (cotizaciones AFP), antecedentes comerciales y respaldo de aval para aprobar o solicitar otro candidato."
      routeParam={shareToken ? `Ficha: ${shareToken}` : undefined}
    />
  );
}
