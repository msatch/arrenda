import type { Broker, Property } from '../../shared/types/domain';

export function buildPublicPropertyUrl(slug: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://umbralarriendo.com';
  return `${origin}/p/${slug}`;
}

export function buildWhatsAppInviteTemplate(
  property: Pick<Property, 'title' | 'comuna' | 'slug'>,
  broker?: Pick<Broker, 'full_name' | 'agency_name'> | null,
): string {
  const publicUrl = buildPublicPropertyUrl(property.slug);
  const firstName = broker?.full_name?.trim().split(/\s+/)[0];
  const agency = broker?.agency_name?.trim();

  const intro = firstName
    ? agency
      ? `Hola, soy ${firstName} de ${agency}.`
      : `Hola, soy ${firstName}.`
    : 'Hola.';

  return `${intro} Para postular a ${property.title} (${property.comuna}), completa tus datos y sube tus documentos en este enlace. Si tienes dudas, escríbeme.\n${publicUrl}`;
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
