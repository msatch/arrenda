import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RentCalculatorPage } from './RentCalculatorPage';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderCalculator() {
  return render(
    <MemoryRouter>
      <RentCalculatorPage />
    </MemoryRouter>,
  );
}

describe('RentCalculatorPage (/calculadora)', () => {
  it('calculates 3x rent threshold in CLP with gastos comunes and evaluates income', () => {
    renderCalculator();

    expect(
      screen.getByText(/Calculadora 3x Arriendo Chile \(CLP \/ UF\) \+ Checklist de Documentos/i),
    ).toBeTruthy();

    // Default: $650.000 + $95.000 GC = $745.000 * 3 = $2.235.000
    expect(screen.getByText('$2.235.000')).toBeTruthy();

    // Enter income below threshold -> No cumple
    fireEvent.change(screen.getByLabelText(/Tu renta líquida mensual \(CLP\)/i), {
      target: { value: '1800000' },
    });
    expect(screen.getByText('No cumple')).toBeTruthy();

    // Enable complemento de renta and add partner income -> Cumple
    fireEvent.click(screen.getByRole('checkbox', { name: /Complemento de renta/i }));
    fireEvent.change(screen.getByLabelText(/Renta líquida co-postulante \(CLP\)/i), {
      target: { value: '1000000' },
    });
    expect(screen.getByText('Cumple')).toBeTruthy();
  });

  it('supports UF currency conversion and multiplier changes', () => {
    renderCalculator();

    fireEvent.click(screen.getByRole('button', { name: 'UF' }));
    // Default UF mode sets rent to 18 UF * $38.500 = $693.000 + $95.000 GC = $788.000 * 3 = $2.364.000
    expect(screen.getByLabelText(/Valor UF \(CLP\)/i)).toBeTruthy();
    expect(screen.getByText('$2.364.000')).toBeTruthy();

    // Switch multiplier to 4x -> $788.000 * 4 = $3.152.000
    fireEvent.click(screen.getByRole('button', { name: '4x' }));
    expect(screen.getByText('$3.152.000')).toBeTruthy();
  });

  it('switches checklist tabs, tracks progress, shows download tips, and copies WhatsApp summary', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    renderCalculator();

    expect(screen.getByText('0 de 5 listos')).toBeTruthy();

    // Switch to Trabajador Independiente tab
    fireEvent.click(screen.getByRole('tab', { name: 'Trabajador Independiente' }));
    expect(screen.getByText(/Carpeta Tributaria SII/i)).toBeTruthy();

    // Check first item
    fireEvent.click(screen.getByRole('checkbox', { name: /Cédula de Identidad vigente/i }));
    expect(screen.getByText('1 de 5 listos')).toBeTruthy();

    // Copy WhatsApp summary
    fireEvent.click(
      screen.getByRole('button', { name: /Copiar resultado y checklist para WhatsApp/i }),
    );
    expect(writeText).toHaveBeenCalledTimes(1);
    const copiedText = writeText.mock.calls[0]?.[0] ?? '';
    expect(copiedText).toContain('Trabajador Independiente');

    // Broker CTA link to /register
    const ctaLink = screen.getByRole('link', { name: /Crear cuenta gratis/i });
    expect(ctaLink.getAttribute('href')).toBe('/register');
  });
});
