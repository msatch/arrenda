import type { DocumentType, EmploymentType, RentCurrency } from '../../shared/types/domain';

export interface DocumentGuide {
  label: string;
  description: string;
  downloadTip: string;
}

export const DOCUMENT_GUIDES: Record<DocumentType, DocumentGuide> = {
  cedula: {
    label: 'Cédula de Identidad',
    description: 'Foto nítida por ambos lados o PDF vigente.',
    downloadTip: 'Toma una foto clara con buena luz (ambos lados) o sube una copia en PDF vigente.',
  },
  liquidacion: {
    label: 'Liquidaciones de sueldo (últimos 3 meses)',
    description: 'Últimas 3 liquidaciones emitidas por tu empleador.',
    downloadTip: 'Descárgalas desde el portal de RR.HH. de tu empresa (Buk, Talana, Rex+ o similar) en PDF.',
  },
  afp_12m: {
    label: 'Certificado de cotizaciones AFP (12 meses)',
    description: 'Certificado con RUT del empleador de los últimos 12 meses.',
    downloadTip:
      'Descárgalo en el portal de tu AFP o con ClaveÚnica en Previred (certificado con RUT del empleador).',
  },
  contrato: {
    label: 'Contrato de trabajo o certificado de antigüedad',
    description: 'Acredita tu vínculo laboral y antigüedad.',
    downloadTip: 'Solicítalo en el área de RR.HH. de tu empresa o descárgalo de tu portal de trabajador.',
  },
  carpeta_sii: {
    label: 'Carpeta Tributaria SII',
    description: 'Carpeta Tributaria Electrónica para solicitar créditos.',
    downloadTip:
      'En sii.cl → Servicios Online → Situación Tributaria → Carpeta Tributaria Electrónica (para solicitar créditos).',
  },
  f22: {
    label: 'Formulario 22 (F22)',
    description: 'Última Declaración Anual de Impuesto a la Renta.',
    downloadTip: 'En sii.cl → Servicios Online → Declaración de Renta → Consulta y seguimiento → Formulario 22.',
  },
  boletas: {
    label: 'Boletas de honorarios (últimos 6 meses)',
    description: 'Resumen de boletas emitidas en los últimos 6 meses.',
    downloadTip: 'En sii.cl → Servicios Online → Boletas de Honorarios Electrónicas → Consultas sobre boletas.',
  },
  f29: {
    label: 'Formularios 29 (F29)',
    description: 'Últimas declaraciones mensuales de IVA.',
    downloadTip: 'En sii.cl → Servicios Online → Impuestos Mensuales → Consulta y seguimiento (F29).',
  },
  dicom_cmf: {
    label: 'Informe Comercial (Dicom / CMF)',
    description: 'Informe de Deudas CMF o Dicom Platinum / Destácame.',
    downloadTip:
      'Informe de Deudas gratuito en conocetudeuda.cmfchile.cl (ClaveÚnica) o Dicom Platinum / Destácame.',
  },
};

const DEPENDENT_DOCS: DocumentType[] = ['cedula', 'liquidacion', 'afp_12m', 'contrato', 'dicom_cmf'];
const INDEPENDENT_DOCS: DocumentType[] = ['cedula', 'carpeta_sii', 'f22', 'boletas', 'f29', 'dicom_cmf'];
const MIXED_DOCS: DocumentType[] = [
  'cedula',
  'liquidacion',
  'afp_12m',
  'carpeta_sii',
  'f22',
  'dicom_cmf',
];

export function getRequiredDocsForEmployment(
  employmentType: EmploymentType,
  propertyRequiredDocs?: DocumentType[],
): DocumentType[] {
  const baseDocs =
    employmentType === 'dependent'
      ? DEPENDENT_DOCS
      : employmentType === 'independent'
        ? INDEPENDENT_DOCS
        : MIXED_DOCS;

  if (!propertyRequiredDocs || propertyRequiredDocs.length === 0) {
    return baseDocs;
  }

  const intersection = baseDocs.filter((doc) => propertyRequiredDocs.includes(doc));
  return intersection.length > 0 ? intersection : baseDocs;
}

export function getEmploymentLabel(employmentType: EmploymentType): string {
  switch (employmentType) {
    case 'dependent':
      return 'Trabajador Dependiente';
    case 'independent':
      return 'Independiente / Honorarios / Empresa';
    case 'mixed':
      return 'Mixto (Dependiente + Independiente)';
  }
}

export function formatClp(amount: number): string {
  return `$${Math.round(amount).toLocaleString('es-CL')}`;
}

export function formatRent(amount: number, currency: RentCurrency): string {
  if (currency === 'UF') {
    return `${amount.toLocaleString('es-CL', { maximumFractionDigits: 2 })} UF`;
  }
  return formatClp(amount);
}

/**
 * Deterministic Chilean RUT validation (Modulo-11).
 */
export function validateRut(rawRut: string): boolean {
  const cleaned = rawRut.replace(/[.\-\s]/g, '').toUpperCase();
  if (!/^\d{7,8}[0-9K]$/.test(cleaned)) {
    return false;
  }

  const body = cleaned.slice(0, -1);
  const dv = cleaned.slice(-1);

  let sum = 0;
  let multiplier = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }

  const remainder = 11 - (sum % 11);
  const expectedDv = remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder);
  return dv === expectedDv;
}

export const LEY_21719_CONSENT_TEXT =
  'Autorizo el tratamiento de mis documentos únicamente para evaluar esta postulación de arriendo. Mis archivos se almacenan de forma privada y se eliminan automáticamente a los 30 días (Ley 21.719).';

export const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
