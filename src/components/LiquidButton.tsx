import React, { useEffect, useRef, useState } from 'react';
import { playCoin, playSuccess, playTap } from '../utils/soundFx';

type LiquidButtonVariant = 'primary' | 'saffron' | 'blue' | 'emerald' | 'glass';
type LiquidButtonSound = 'tap' | 'success' | 'coin' | 'none';

interface LiquidButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: LiquidButtonVariant;
  sound?: LiquidButtonSound;
  children: React.ReactNode;
}

interface InnerRipple {
  id: number;
  x: number;
  y: number;
  size: number;
}

const VARIANT_CLASSES: Record<
  LiquidButtonVariant,
  { base: string; hoverGlow: string; sheen: string; ripple: string; ring: string }
> = {
  primary: {
    base: 'bg-[#141527] text-white shadow-[0_8px_20px_rgba(20,21,39,0.24)] dark:bg-saffron dark:shadow-[0_8px_20px_rgba(255,107,0,0.28)]',
    hoverGlow:
      'bg-gradient-to-r from-[#FF6B00] to-[#FF8C3A] shadow-[0_10px_26px_rgba(255,107,0,0.34)]',
    sheen: 'via-white/25',
    ripple: 'rgba(255, 255, 255, 0.42)',
    ring: 'border-saffron/60',
  },
  saffron: {
    base: 'bg-gradient-to-r from-[#FF6B00] to-[#FF8C3A] text-white shadow-[0_8px_20px_rgba(255,107,0,0.28)]',
    hoverGlow:
      'bg-gradient-to-r from-[#E55E00] to-[#FF7A1F] shadow-[0_12px_28px_rgba(255,107,0,0.40)]',
    sheen: 'via-white/30',
    ripple: 'rgba(255, 255, 255, 0.46)',
    ring: 'border-saffron/65',
  },
  blue: {
    base: 'bg-gradient-to-r from-[#2563EB] to-[#3A86FF] text-white shadow-[0_8px_20px_rgba(58,134,255,0.28)]',
    hoverGlow:
      'bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] shadow-[0_12px_28px_rgba(58,134,255,0.40)]',
    sheen: 'via-white/30',
    ripple: 'rgba(255, 255, 255, 0.44)',
    ring: 'border-family-blue/65',
  },
  emerald: {
    base: 'bg-gradient-to-r from-[#15703E] to-[#1B8A4E] text-white shadow-[0_8px_20px_rgba(27,138,78,0.28)]',
    hoverGlow:
      'bg-gradient-to-r from-[#115E34] to-[#15703E] shadow-[0_12px_28px_rgba(27,138,78,0.38)]',
    sheen: 'via-white/28',
    ripple: 'rgba(255, 255, 255, 0.44)',
    ring: 'border-deep-green/65',
  },
  glass: {
    base: 'glass-panel-subtle text-text-primary',
    hoverGlow: 'bg-white/55 dark:bg-white/10',
    sheen: 'via-white/40 dark:via-white/15',
    ripple: 'rgba(255, 107, 0, 0.24)',
    ring: 'border-saffron/45',
  },
};

/**
 * Tactile, GPU-composited button with diagonal light-sheen sweep,
 * cursor-origin liquid click ripple, elastic bounce settle, ring flash, and optional Web Audio FX.
 */
export const LiquidButton: React.FC<LiquidButtonProps> = ({
  variant = 'primary',
  sound = 'tap',
  className = '',
  children,
  disabled,
  type = 'button',
  onPointerDown,
  onClick,
  ...rest
}) => {
  const styles = VARIANT_CLASSES[variant];
  const [ripples, setRipples] = useState<InnerRipple[]>([]);
  const [pulseKey, setPulseKey] = useState(0);
  const nextIdRef = useRef(1);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    onPointerDown?.(e);
    if (disabled || e.button !== 0) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const size = Math.max(rect.width, rect.height) * 0.9;
    const id = nextIdRef.current++;

    setRipples((prev) => [...prev.slice(-2), { id, x, y, size }]);
    const timer = window.setTimeout(() => {
      setRipples((prev) => prev.filter((item) => item.id !== id));
    }, 540);
    timersRef.current.push(timer);
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled) {
      if (sound === 'tap') playTap();
      else if (sound === 'success') playSuccess();
      else if (sound === 'coin') playCoin();

      setPulseKey((k) => k + 1);
      const timer = window.setTimeout(() => setPulseKey(0), 460);
      timersRef.current.push(timer);
    }
    onClick?.(e);
  };

  return (
    <span className={`relative inline-flex ${className.includes('w-full') ? 'w-full' : ''}`}>
      {pulseKey > 0 && (
        <span
          key={pulseKey}
          aria-hidden="true"
          className={`animate-success-ring pointer-events-none absolute inset-0 rounded-[inherit] border-2 ${styles.ring}`}
          style={{ borderRadius: 'inherit' }}
        />
      )}
      <button
        type={type}
        disabled={disabled}
        data-liquid-btn="true"
        data-no-sound="true"
        onPointerDown={handlePointerDown}
        onClick={handleClick}
        className={`group relative inline-flex cursor-pointer items-center justify-center gap-2 overflow-hidden font-bold whitespace-nowrap will-change-transform transition-transform duration-[260ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-saffron disabled:pointer-events-none disabled:opacity-50 ${
          pulseKey > 0 ? 'animate-btn-bounce' : ''
        } ${styles.base} ${className}`}
        {...rest}
      >
        {/* Crossfading hover surface / glow (opacity-only, zero box-shadow animation) */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:opacity-100 ${styles.hoverGlow}`}
        />

        {/* Diagonal specular sheen sweep on hover */}
        <span
          aria-hidden="true"
          className={`liquid-sheen pointer-events-none absolute inset-y-0 -left-1/3 w-2/3 -skew-x-12 bg-gradient-to-r from-transparent ${styles.sheen} to-transparent opacity-0 -translate-x-full transition-[transform,opacity] duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[220%] group-hover:opacity-100`}
        />

        {/* Cursor-origin liquid click ripples */}
        {ripples.map((r) => (
          <span
            key={r.id}
            aria-hidden="true"
            className="animate-liquid-ripple pointer-events-none absolute rounded-full"
            style={{
              left: r.x,
              top: r.y,
              width: r.size,
              height: r.size,
              background: `radial-gradient(circle, ${styles.ripple} 0%, transparent 70%)`,
            }}
          />
        ))}

        {/* Content stays crisp above overlay layers */}
        <span className="relative z-10 inline-flex items-center justify-center gap-2">
          {children}
        </span>
      </button>
    </span>
  );
};
