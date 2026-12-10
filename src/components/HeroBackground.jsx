import React from 'react';
import { withBase } from '../lib/paths';

// Photographic background for a page hero. `name` matches the files in
// public/heroes (<name>-960/1920/2560.webp). Place inside a relative,
// overflow-hidden container; the scrims keep the white hero copy readable.
export default function HeroBackground({ name, position = 'object-center' }) {
  const src = (w) => withBase(`/heroes/${name}-${w}.webp`);
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
      <img
        src={src(1920)}
        srcSet={[960, 1920, 2560].map((w) => `${src(w)} ${w}w`).join(', ')}
        sizes="(max-width: 768px) 200vw, 100vw"
        alt=""
        fetchPriority="high"
        decoding="async"
        className={`absolute inset-0 w-full h-full object-cover select-none ${position}`}
      />
      {/* Copy spans the full width on small screens, so darken evenly there */}
      <div className="absolute inset-0 bg-afrilink-navy/75 lg:hidden" />
      <div className="absolute inset-0 hidden lg:block bg-gradient-to-r from-afrilink-navy/90 via-afrilink-navy/70 to-afrilink-navy/10" />
    </div>
  );
}
