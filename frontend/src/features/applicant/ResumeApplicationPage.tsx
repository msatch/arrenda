import { useParams } from 'react-router-dom';
import { PagePlaceholder } from '../../shared/components/PagePlaceholder';

export function ResumeApplicationPage() {
  const { resumeToken } = useParams<{ resumeToken: string }>();

  return (
    <PagePlaceholder
      surfaceLabel="Postulante"
      title="Continuar tu postulación"
      description="Retoma la carga de tus documentos pendientes o comparte el enlace privado con tu co-postulante (complemento de renta) o aval."
      routeParam={resumeToken ? `Token: ${resumeToken}` : undefined}
    />
  );
}
