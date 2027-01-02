import React from 'react';
import { resolveCategoryIcon } from '../utils/categoryIcons';

interface CategoryIconProps {
  iconKey?: string;
  name?: string;
  size?: number;
  className?: string;
}

export const CategoryIcon: React.FC<CategoryIconProps> = ({
  iconKey,
  name,
  size = 18,
  className = '',
}) => {
  const { Icon } = resolveCategoryIcon(iconKey, name);
  return <Icon size={size} strokeWidth={2} className={className} aria-hidden="true" />;
};

interface CategoryIconBoxProps {
  iconKey?: string;
  name?: string;
  size?: 'sm' | 'md' | 'lg';
  colorHex?: string;
}

export const CategoryIconBox: React.FC<CategoryIconBoxProps> = ({
  iconKey,
  name,
  size = 'md',
  colorHex,
}) => {
  const resolved = resolveCategoryIcon(iconKey, name);
  const accent = colorHex || resolved.color;
  const dims =
    size === 'sm'
      ? 'h-8 w-8 rounded-lg'
      : size === 'lg'
      ? 'h-12 w-12 rounded-[14px]'
      : 'h-11 w-11 rounded-xl';
  const iconSize = size === 'sm' ? 15 : size === 'lg' ? 22 : 19;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${dims}`}
      style={{
        backgroundColor: `${accent}18`,
        color: accent,
      }}
      aria-hidden="true"
    >
      <resolved.Icon size={iconSize} strokeWidth={2} />
    </span>
  );
};
