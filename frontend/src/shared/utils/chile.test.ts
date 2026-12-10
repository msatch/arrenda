import { describe, expect, it } from 'vitest';
import {
  computeRutCheckDigit,
  formatClp,
  formatRut,
  formatUf,
  isValidRut,
  normalizeRut,
} from './chile';

describe('Chilean RUT helpers', () => {
  it('normalizes RUT strings by stripping dots, hyphens, and whitespace', () => {
    expect(normalizeRut(' 12.345.678-k ')).toBe('12345678K');
    expect(normalizeRut('76123456-7')).toBe('761234567');
  });

  it('computes RUT check digits including 0 and K', () => {
    expect(computeRutCheckDigit('11111111')).toBe('1');
    expect(computeRutCheckDigit('12345678')).toBe('5');
    expect(computeRutCheckDigit('76086428')).toBe('5');
    expect(computeRutCheckDigit('20000003')).toBe('K');
    expect(computeRutCheckDigit('10000004')).toBe('0');
  });

  it('validates valid and invalid RUTs', () => {
    expect(isValidRut('12.345.678-5')).toBe(true);
    expect(isValidRut('20.000.003-k')).toBe(true);
    expect(isValidRut('10.000.004-0')).toBe(true);
    expect(isValidRut('12.345.678-9')).toBe(false);
    expect(isValidRut('1')).toBe(false);
    expect(isValidRut('')).toBe(false);
  });

  it('formats RUTs with thousand separators and hyphen', () => {
    expect(formatRut('123456785')).toBe('12.345.678-5');
    expect(formatRut('9876543k')).toBe('9.876.543-K');
  });
});

describe('Chilean currency helpers', () => {
  it('formats CLP amounts with dot thousand separators', () => {
    expect(formatClp(650000)).toBe('$650.000');
    expect(formatClp(1450000.4)).toBe('$1.450.000');
    expect(formatClp(-50000)).toBe('-$50.000');
  });

  it('formats UF amounts with es-CL decimals', () => {
    expect(formatUf(18.5)).toBe('UF 18,50');
    expect(formatUf(24, 1)).toBe('UF 24,0');
  });
});
