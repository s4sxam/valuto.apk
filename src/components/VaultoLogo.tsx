import React from 'react';

interface VaultoLogoProps {
  size?: number;
  className?: string;
}

/**
 * Valuto brand mark — abstract geometric Vault-Coin glyph (no letters).
 * Signature Valuto saffron (#FF6B00) rounded field framing a matte obsidian (#0F1014)
 * hexagonal vault nut with a diagonal coin channel and crisp white core orb.
 * Pure flat vector symmetry, engineered to stand out from 16px favicon to 512px mobile icon.
 */
export const VaultoLogo: React.FC<VaultoLogoProps> = ({
  size = 32,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="64" height="64" rx="15" fill="#FF6B00" />
    <path
      d="M27.32 12.70Q32.00 10.00 36.68 12.70L46.38 18.30Q51.05 21.00 51.05 26.40L51.05 37.60Q51.05 43.00 46.38 45.70L36.68 51.30Q32.00 54.00 27.32 51.30L17.62 45.70Q12.95 43.00 12.95 37.60L12.95 26.40Q12.95 21.00 17.62 18.30Z"
      fill="#0F1014"
    />
    <rect
      x="8.83"
      y="29.05"
      width="33.00"
      height="13.60"
      rx="6.80"
      transform="rotate(-30 25.33 35.85)"
      fill="#FF6B00"
    />
    <circle cx="33.73" cy="31.00" r="4.45" fill="#FFFFFF" />
  </svg>
);

export const GoogleLogo: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);
