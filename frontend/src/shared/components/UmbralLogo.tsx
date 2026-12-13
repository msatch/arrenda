import inversoLogo from '../../assets/brand/inverso.svg';
import simboloLogo from '../../assets/brand/simbolo.svg';
import tintaLogo from '../../assets/brand/tinta.svg';
import umbralLogo from '../../assets/brand/umbral.svg';

export type UmbralLogoVariant = 'default' | 'inverse' | 'ink' | 'symbol';

export interface UmbralLogoProps {
  variant?: UmbralLogoVariant;
  height?: number;
  decorative?: boolean;
}

const LOGO_ASSETS: Record<
  UmbralLogoVariant,
  { src: string; aspectRatio: number }
> = {
  default: { src: umbralLogo, aspectRatio: 438.1 / 98 },
  inverse: { src: inversoLogo, aspectRatio: 438.1 / 98 },
  ink: { src: tintaLogo, aspectRatio: 438.1 / 98 },
  symbol: { src: simboloLogo, aspectRatio: 92 / 98 },
};

export function UmbralLogo({
  variant = 'default',
  height = 28,
  decorative = false,
}: UmbralLogoProps) {
  const asset = LOGO_ASSETS[variant];
  const width = Math.round(height * asset.aspectRatio);

  return (
    <img
      src={asset.src}
      alt={decorative ? '' : 'Umbral'}
      width={width}
      height={height}
      aria-hidden={decorative || undefined}
      style={{
        display: 'block',
        height,
        width: 'auto',
        flexShrink: 0,
      }}
    />
  );
}
