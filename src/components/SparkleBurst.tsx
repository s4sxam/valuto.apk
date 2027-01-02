import React from 'react';

interface SparkleBurstProps {
  /** Increment or change this key whenever you want to replay the sparkle burst */
  triggerKey: number;
  className?: string;
}

const SPARKS = [
  { tx: '-38px', ty: '-30px', color: '#FF6B00', delay: '0ms', size: 6 },
  { tx: '36px', ty: '-32px', color: '#34D399', delay: '30ms', size: 7 },
  { tx: '0px', ty: '-44px', color: '#FBBF24', delay: '15ms', size: 6 },
  { tx: '-46px', ty: '4px', color: '#3A86FF', delay: '50ms', size: 5 },
  { tx: '46px', ty: '6px', color: '#EC4899', delay: '45ms', size: 5 },
  { tx: '-24px', ty: '28px', color: '#34D399', delay: '70ms', size: 5 },
  { tx: '24px', ty: '26px', color: '#FF8C3A', delay: '60ms', size: 6 },
  { tx: '-18px', ty: '-40px', color: '#A78BFA', delay: '25ms', size: 4 },
  { tx: '18px', ty: '-38px', color: '#34D399', delay: '40ms', size: 4 },
  { tx: '0px', ty: '34px', color: '#FBBF24', delay: '80ms', size: 5 },
  { tx: '-30px', ty: '16px', color: '#6366F1', delay: '35ms', size: 4 },
  { tx: '30px', ty: '-14px', color: '#FBBF24', delay: '55ms', size: 5 },
];

/**
 * Lightweight pure-CSS GPU sparkle burst with expanding ring halo for wins, income inflows, and goal completions.
 */
export const SparkleBurst: React.FC<SparkleBurstProps> = ({
  triggerKey,
  className = '',
}) => {
  if (triggerKey <= 0) return null;

  return (
    <span
      key={triggerKey}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-visible ${className}`}
    >
      <span className="animate-success-ring absolute h-12 w-12 rounded-full border-2 border-deep-green/60" />
      {SPARKS.map((s, idx) => (
        <span
          key={idx}
          className="sparkle-dot absolute rounded-full"
          style={
            {
              width: s.size,
              height: s.size,
              backgroundColor: s.color,
              boxShadow: `0 0 10px ${s.color}`,
              animationDelay: s.delay,
              '--spark-tx': s.tx,
              '--spark-ty': s.ty,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
};
