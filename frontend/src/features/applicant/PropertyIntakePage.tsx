import { useParams } from 'react-router-dom';
import { PagePlaceholder } from '../../shared/components/PagePlaceholder';

export function PropertyIntakePage() {
  const { slug } = useParams<{ slug: string }>();

  return (
    <PagePlaceholder
      surfaceLabel="Postulante"
      title="Postulación de arriendo"
      description="Completa tu pre-calificación rápida con tus datos, RUT, renta líquida aproximada y sube tu documentación (liquidación de sueldo, cotizaciones AFP o Carpeta Tributaria SII)."
      routeParam={slug ? `Enlace: /p/${slug}` : undefined}
    />
  );
}
