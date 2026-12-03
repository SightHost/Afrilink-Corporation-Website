import React from 'react';
import { withBase } from '../lib/paths';

// Logos from the Afrilink Brand Asset Pack (03_Web/svg), copied to public/brand.
// The SVGs carry the logo's clear space inside the file, so give them a little more height than a tight PNG.
//   onDark:  the full logo with white "AFRI" and tagline, for dark backgrounds (the footer)
//   compact: without "Corporation (Pty) Ltd", for small sizes such as the header
//   variant="icon": the swoosh mark only
const SOURCES = {
  light: '/brand/logo-light-bg.svg',
  dark: '/brand/logo-dark-bg.svg',
  compact: '/brand/logo-compact-light-bg.svg',
  mark: '/brand/mark.svg',
};

export default function AfrilinkLogo({ className = '', imgClassName = 'h-12', variant = 'full', onDark = false, compact = false, onClick }) {
  const src = variant === 'icon' ? SOURCES.mark : onDark ? SOURCES.dark : compact ? SOURCES.compact : SOURCES.light;
  const [width, height] = variant === 'icon' ? [614, 444] : compact ? [1299, 539] : [1299, 633];

  return (
    <div
      onClick={onClick}
      className={`inline-flex items-center cursor-pointer select-none ${className}`}
      title="Afrilink Corporation (Pty) Ltd"
    >
      <img
        src={withBase(src)}
        alt="Afrilink Corporation"
        width={width}
        height={height}
        className={`${imgClassName} w-auto object-contain`}
      />
    </div>
  );
}
