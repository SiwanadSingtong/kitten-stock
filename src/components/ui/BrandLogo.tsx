import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * BrandLogo — Pure geometric vector brand mark for Kitten Stock
 * (Isometric Stock Cube × Minimalist Cat-Ear Silhouette).
 * Rendered as inline SVG so it displays instantaneously without network or cache issues.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 32, className = '' }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      aria-label="Kitten Stock Logo"
      role="img"
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-[22.5%] select-none ring-1 ring-black/6 dark:ring-white/15 ${className}`}
    >
      {/* Warm Obsidian Squircle Container */}
      <rect width="512" height="512" rx="116" fill="#141413" />

      {/* Top Plane: Cat-Ear Crown / Open Vault Lid */}
      <path
        d="M126 190
           L126 128
           C126 114 142 107 153 116
           L214 166
           L298 166
           L359 116
           C370 107 386 114 386 128
           L386 190
           L256 262
           Z"
        fill="#F7F6F3"
      />

      {/* Left Isometric Cube Facet */}
      <path
        d="M126 214
           L245 280
           L245 394
           C245 400 239 403 234 400
           L134 344
           C129 341 126 336 126 330
           Z"
        fill="#C9C5BC"
      />

      {/* Right Isometric Cube Facet */}
      <path
        d="M386 214
           L267 280
           L267 394
           C267 400 273 403 278 400
           L378 344
           C383 341 386 336 386 330
           Z"
        fill="#E8E5DD"
      />

      {/* Minimalist Stock-Check Accent Slash (Sage) */}
      <path d="M294 318 L358 282 L358 302 L294 338 Z" fill="#5EC299" />
    </svg>
  );
};
