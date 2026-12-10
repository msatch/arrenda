/**
 * Client-side Chilean formatting and lightweight RUT helpers.
 * Authoritative financial & anti-fraud verification runs on the backend.
 */

export function normalizeRut(input: string): string {
  return input.replace(/[^0-9kK]/g, '').toUpperCase();
}

export function computeRutCheckDigit(body: string): string {
  const digits = body.replace(/\D/g, '');
  let sum = 0;
  let multiplier = 2;

  for (let i = digits.length - 1; i >= 0; i -= 1) {
    sum += Number(digits[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }

  const remainder = 11 - (sum % 11);
  if (remainder === 11) return '0';
  if (remainder === 10) return 'K';
  return String(remainder);
}

export function isValidRut(input: string): boolean {
  const clean = normalizeRut(input);
  if (clean.length < 2) return false;

  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  if (!/^\d+$/.test(body)) return false;

  return computeRutCheckDigit(body) === dv;
}

export function formatRut(input: string): string {
  const clean = normalizeRut(input);
  if (clean.length < 2) return clean;

  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  const formattedBody = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  return `${formattedBody}-${dv}`;
}

export function formatClp(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  const formatted = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  return `${sign}$${formatted}`;
}

export function formatUf(amount: number, decimals = 2): string {
  const formatted = amount.toLocaleString('es-CL', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return `UF ${formatted}`;
}
