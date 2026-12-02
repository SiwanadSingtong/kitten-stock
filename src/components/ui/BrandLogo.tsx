import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * BrandLogo — Renders the custom Kitten Stock emblem (kitten in parcel box)
 * with crisp high-DPI scaling and subtle light/dark surface ring.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 32, className = '' }) => {
  return (
    <img
      src="/icon-192.png?v=2"
      alt="Kitten Stock Logo"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-[22.5%] object-contain select-none shadow-xs ring-1 ring-black/6 dark:ring-white/12 ${className}`}
    />
  );
};
