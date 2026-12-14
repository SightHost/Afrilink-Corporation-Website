import React from 'react';
import { Mail, Phone, MapPin, ArrowUpRight, ShieldCheck, Heart } from 'lucide-react';
import AfrilinkLogo from './AfrilinkLogo';
import { withBase } from '../lib/paths';
import { Button } from '../ui/index.js';

// lucide-react v1 dropped brand icons, so these are inline equivalents.
const iconProps = {
  xmlns: 'http://www.w3.org/2000/svg',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

const Linkedin = ({ className }) => (
  <svg {...iconProps} className={className}>
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
    <rect width="4" height="12" x="2" y="9" />
    <circle cx="4" cy="4" r="2" />
  </svg>
);

const Facebook = ({ className }) => (
  <svg {...iconProps} className={className}>
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);

const Instagram = ({ className }) => (
  <svg {...iconProps} className={className}>
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </svg>
);

export default function Footer({ onNavigate, onOpenLegal }) {
  return (
    <footer className="relative bg-afrilink-orange text-white/85 overflow-hidden">
      {/* Pan-African symbol wall background */}
      {/* Tiled at near-native size (zoomed out) instead of stretched to cover */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-85 pointer-events-none select-none bg-repeat bg-top"
        style={{
          backgroundImage: `url(${withBase('/footer-bg.webp')})`,
          backgroundSize: 'auto 260px',
        }}
      />
      <div className="absolute inset-0 bg-afrilink-ink/30 pointer-events-none" />

      {/* Main Footer Container */}
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-8 pb-10 border-b border-afrilink-orange-soft">
          {/* Brand Info & Tagline (lg: 4 cols) */}
          <div className="lg:col-span-4 space-y-4">
            <div>
              <AfrilinkLogo onDark imgClassName="h-[84px]" onClick={() => onNavigate?.('home')} />
            </div>
            
            <div className="inline-block px-3 py-1 rounded-full bg-afrilink-gold text-[13px] font-heading font-semibold text-afrilink-navy">
              Making Diaspora Work
            </div>

            {/* Social Channels */}
            <div className="pt-2">
              <div className="text-[13px] text-white mb-3 font-semibold">
                Connect With Leadership
              </div>
              <div className="flex items-center gap-3">
                <a
                  href="https://www.linkedin.com/company/afrilink-corporation"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full border border-white/40 text-white hover:bg-white hover:text-afrilink-orange-strong flex items-center justify-center transition-all duration-300"
                  aria-label="Afrilink on LinkedIn"
                >
                  <Linkedin className="w-4 h-4" />
                </a>
                <a
                  href="https://www.facebook.com/afrilinkcorp"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full border border-white/40 text-white hover:bg-white hover:text-afrilink-orange-strong flex items-center justify-center transition-all duration-300"
                  aria-label="Afrilink on Facebook"
                >
                  <Facebook className="w-4 h-4" />
                </a>
                <a
                  href="https://www.instagram.com/afrilink_group"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full border border-white/40 text-white hover:bg-white hover:text-afrilink-orange-strong flex items-center justify-center transition-all duration-300"
                  aria-label="Afrilink on Instagram"
                >
                  <Instagram className="w-4 h-4" />
                </a>
              </div>
            </div>
          </div>

          {/* Quick Nav Columns (lg: 8 cols total) */}
          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-8">
            {/* About Column */}
            <div>
              <h4 className="relative text-base font-heading font-semibold text-white mb-4 pb-2.5 after:absolute after:left-0 after:bottom-0 after:h-0.5 after:w-10 after:rounded-full after:bg-afrilink-gold">
                About Group
              </h4>
              <ul className="space-y-2 text-sm text-white/80">
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('about')} className="text-left hover:text-afrilink-gold transition-colors">
                    Company Overview
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('about/ceo')} className="text-left hover:text-afrilink-gold transition-colors">
                    Dr Molefe Mokgatle (CEO)
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('about/shareholders')} className="text-left hover:text-afrilink-gold transition-colors">
                    Shareholding Structure
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('about/gallery')} className="text-left hover:text-afrilink-gold transition-colors">
                    Corporate Gallery
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('about')} className="text-left hover:text-afrilink-gold transition-colors">
                    Strategic Alliances
                  </Button>
                </li>
              </ul>
            </div>

            {/* Governance Column */}
            <div>
              <h4 className="relative text-base font-heading font-semibold text-white mb-4 pb-2.5 after:absolute after:left-0 after:bottom-0 after:h-0.5 after:w-10 after:rounded-full after:bg-afrilink-gold">
                Governance
              </h4>
              <ul className="space-y-2 text-sm text-white/80">
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('governance/bbee')} className="text-left hover:text-afrilink-gold transition-colors">
                    B-BBEE Verification
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('governance/compliance')} className="text-left hover:text-afrilink-gold transition-colors">
                    CIPC Registration
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('governance/compliance')} className="text-left hover:text-afrilink-gold transition-colors">
                    SARS Tax Pin
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('governance/compliance')} className="text-left hover:text-afrilink-gold transition-colors">
                    King IV Governance
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('governance/good-standing')} className="text-left hover:text-afrilink-gold transition-colors">
                    COIDA Good Standing
                  </Button>
                </li>
              </ul>
            </div>

            {/* Investments Column */}
            <div>
              <h4 className="relative text-base font-heading font-semibold text-white mb-4 pb-2.5 after:absolute after:left-0 after:bottom-0 after:h-0.5 after:w-10 after:rounded-full after:bg-afrilink-gold">
                Sectors & Holdings
              </h4>
              <ul className="space-y-2 text-sm text-white/80">
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('investments/mining')} className="text-left hover:text-afrilink-gold transition-colors">
                    Mining & Commodities
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('investments/infrastructure')} className="text-left hover:text-afrilink-gold transition-colors">
                    Infrastructure & Civils
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('investments/digital')} className="text-left hover:text-afrilink-gold transition-colors">
                    Digital Engineering
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('investments/human-capital')} className="text-left hover:text-afrilink-gold transition-colors">
                    Human Capital Academy
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('investments/strategic')} className="text-left hover:text-afrilink-gold transition-colors">
                    Strategic Ventures
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('investments')} className="text-afrilink-gold font-semibold hover:underline">
                    All Holdings (6+) →
                  </Button>
                </li>
              </ul>
            </div>

            {/* Contact & Brief Column */}
            <div>
              <h4 className="relative text-base font-heading font-semibold text-white mb-4 pb-2.5 after:absolute after:left-0 after:bottom-0 after:h-0.5 after:w-10 after:rounded-full after:bg-afrilink-gold">
                Engage
              </h4>
              <ul className="space-y-2 text-sm text-white/80">
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('contact')} className="text-white font-semibold hover:text-afrilink-gold hover:underline flex items-center gap-1">
                    <span>Contact Us</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </Button>
                </li>
                <li>
                  <Button variant="plain" onPress={() => onNavigate?.('contact')} className="text-left hover:text-afrilink-gold transition-colors">
                    Head Office Details
                  </Button>
                </li>
                <li>
                  <span className="text-white/80 block text-[13px] mt-2">Sandton, Johannesburg</span>
                </li>
                <li>
                  <a href="mailto:info@afrilink.co.za" className="text-white/80 hover:text-afrilink-gold transition-colors block text-[13px]">
                    info@afrilink.co.za
                  </a>
                </li>
                <li>
                  <a href="tel:+27115685357" className="text-white/80 hover:text-afrilink-gold transition-colors block text-[13px]">
                    011 568 5357
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Corporate Leadership Credit */}
        <div className="pt-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-white/80">
          <div>
            <strong className="text-white font-semibold">Afrilink Corporation (Pty) Ltd</strong> · Chairman & CEO: <span className="text-white font-semibold">Dr Molefe M.D. Mokgatle</span>
          </div>
          <div className="flex items-center gap-2 text-[13px] text-white/80">
            <ShieldCheck className="w-4 h-4 text-afrilink-gold" />
            <span>King IV & POPIA Compliant Sovereign Entity</span>
          </div>
        </div>
      </div>

      {/* Legal & Copyright */}
      <div className="relative z-10 bg-afrilink-navy">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col md:flex-row items-center justify-between gap-4 text-[13px] text-white/40">
          <div>
            © {new Date().getFullYear()} AFRILINK CORPORATION (Pty) Ltd. All rights reserved. Registered in the Republic of South Africa.
          </div>
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <Button
              variant="plain"
              onPress={() => onOpenLegal?.('popia')}
              className="text-white/80 hover:text-afrilink-gold transition-colors"
            >
              Privacy Policy (POPIA)
            </Button>
            <span>·</span>
            <Button
              variant="plain"
              onPress={() => onOpenLegal?.('paia')}
              className="text-white/80 hover:text-afrilink-gold transition-colors"
            >
              PAIA Manual
            </Button>
            <span>·</span>
            <Button
              variant="plain"
              onPress={() => onOpenLegal?.('terms')}
              className="text-white/80 hover:text-afrilink-gold transition-colors"
            >
              Terms & Regulatory Disclosures
            </Button>
          </div>
        </div>
      </div>
    </footer>
  );
}
