import type { Property } from '../../shared/types/domain';

export function buildPublicPropertyUrl(slug: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://app.arrendatarioexpress.cl';
  return `${origin}/p/${slug}`;
}

export function buildWhatsAppInviteTemplate(property: Pick<Property, 'title' | 'comuna' | 'slug'>): string {
  const publicUrl = buildPublicPropertyUrl(property.slug);
  return `¡Hola! Sí, ${property.title} en ${property.comuna} sigue disponible. Para agendar visita y postular rápido, completa tus datos en 2 minutos aquí: ${publicUrl}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
