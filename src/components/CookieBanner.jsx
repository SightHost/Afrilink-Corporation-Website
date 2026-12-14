import React, { useState, useEffect } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { Button, Card } from '../ui/index.js';

export default function CookieBanner({ onOpenLegal }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const consent = localStorage.getItem('afrilink_popia_consent');
    if (!consent) {
      // Show banner after brief delay
      const timer = setTimeout(() => setVisible(true), 1200);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleAccept = () => {
    localStorage.setItem('afrilink_popia_consent', 'accepted');
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:max-w-sm z-50 animate-slide-up">
      <Card className="bg-afrilink-surface border border-afrilink-grey-light text-afrilink-fg p-4 rounded-lg shadow-card-hover relative">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-afrilink-orange-strong shrink-0 mt-0.5" />
          <div>
            <p className="text-[13px] text-afrilink-fg-80 leading-[1.55] mb-3">
              We use functional cookies only, and process personal data under South Africa's POPI Act.
            </p>
            <div className="flex items-center gap-4">
              <Button
                variant="plain"
                onPress={handleAccept}
                className="px-4 py-1.5 min-h-[36px] btn-glass btn-glass-orange text-afrilink-navy text-[13px] font-semibold rounded-full"
              >
                Accept
              </Button>
              <Button
                variant="plain"
                onPress={() => onOpenLegal?.('popia')}
                className="text-[13px] font-semibold text-afrilink-fg hover:text-afrilink-orange-strong underline underline-offset-4 decoration-afrilink-grey transition-colors"
              >
                Read the POPIA notice
              </Button>
            </div>
          </div>
          <Button
            variant="plain"
            onPress={() => setVisible(false)}
            className="text-afrilink-fg-60 hover:text-afrilink-fg transition-colors p-1"
            aria-label="Dismiss banner"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>
      </Card>
    </div>
  );
}
