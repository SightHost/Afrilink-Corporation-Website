import React from 'react';
import CTAButton from '../components/CTAButton';

export default function NotFoundPage({ onNavigate }) {
  return (
    <div className="min-h-[70vh] bg-afrilink-surface flex items-center">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-36 pb-24 text-center">
        <span className="text-xs uppercase tracking-widest font-bold text-afrilink-orange">Error 404</span>
        <h1 className="font-heading text-4xl sm:text-5xl font-semibold text-afrilink-fg mt-2 mb-4">
          Page not found
        </h1>
        <p className="text-afrilink-fg-60 text-lg leading-relaxed mb-8">
          The page you are looking for has moved or no longer exists.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <CTAButton variant="orange" size="md" onClick={() => onNavigate('home')}>
            Back to Home
          </CTAButton>
          <CTAButton variant="outline" size="md" onClick={() => onNavigate('contact')}>
            Contact Us
          </CTAButton>
        </div>
      </div>
    </div>
  );
}
