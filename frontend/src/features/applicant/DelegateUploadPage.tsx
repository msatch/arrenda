import { useParams } from 'react-router-dom';
import { PagePlaceholder } from '../../shared/components/PagePlaceholder';

export function DelegateUploadPage() {
  const { delegateToken } = useParams<{ delegateToken: string }>();

  return (
    <PagePlaceholder
      surfaceLabel="Aval / Co-postulante"
      title="Carga privada de documentos"
      description="Sube directamente tu cédula de identidad, liquidación de sueldo y cotizaciones AFP para respaldar esta postulación como complemento de renta o aval."
      routeParam={delegateToken ? `Invitación: ${delegateToken}` : undefined}
    />
  );
}
