import React from 'react';
import { Mail, Phone, MapPin, ArrowUpRight, ShieldCheck, Heart } from 'lucide-react';
import AfrilinkLogo from './AfrilinkLogo';
import { withBase } from '../lib/paths';
import { officeAddress } from '../data/corporateData';
import CreditStrip from './CreditStrip';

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
    <footer className="sh-credit-host relative bg-afrilink-navy text-white/85 overflow-hidden">
      {/* Pan-African symbol wall background, scaled to cover, with the same
          navy scrim as the page heroes. Footer copy spans the full width on
          wide screens too, so the gradient stops at 60% rather than fading out. */}
      <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
        <img
          src={withBase('/footer/symbol-wall-1920.webp')}
          srcSet={[960, 1920, 2560].map((w) => `${withBase(`/footer/symbol-wall-${w}.webp`)} ${w}w`).join(', ')}
          sizes="(max-width: 768px) 200vw, 100vw"
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-top select-none"
        />
        <div className="absolute inset-0 bg-afrilink-navy/75 lg:hidden" />
        <div className="absolute inset-0 hidden lg:block bg-gradient-to-r from-afrilink-navy/90 via-afrilink-navy/75 to-afrilink-navy/60" />
        {/* Drop shadow cast by the section above onto the footer's top edge */}
        <div className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-black/70 via-black/30 to-transparent" />
      </div>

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
                  className="w-9 h-9 rounded-full border border-white/40 text-white hover:bg-white hover:text-afrilink-orange flex items-center justify-center transition-all duration-300"
                  aria-label="Afrilink on LinkedIn"
                >
                  <Linkedin className="w-4 h-4" />
                </a>
                <a
                  href="https://www.facebook.com/afrilinkcorp"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full border border-white/40 text-white hover:bg-white hover:text-afrilink-orange flex items-center justify-center transition-all duration-300"
                  aria-label="Afrilink on Facebook"
                >
                  <Facebook className="w-4 h-4" />
                </a>
                <a
                  href="https://www.instagram.com/afrilink_group"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-full border border-white/40 text-white hover:bg-white hover:text-afrilink-orange flex items-center justify-center transition-all duration-300"
                  aria-label="Afrilink on Instagram"
                >
                  <Instagram className="w-4 h-4" />
                </a>
              </div>
            </div>
          </div>

          {/* Quick Nav Columns (lg: 8 cols total) */}
          <div className="md:col-span-2 lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-8">
            {/* About Column */}
            <div>
              <h4 className="relative text-base font-heading font-semibold text-white mb-4 pb-2.5 after:absolute after:left-0 after:bottom-0 after:h-0.5 after:w-10 after:rounded-full after:bg-afrilink-gold">
                About Group
              </h4>
              <ul className="space-y-2 text-sm text-white/80">
                <li>
                  <button onClick={() => onNavigate?.('about')} className="text-left hover:text-afrilink-gold transition-colors">
                    Company Overview
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('about/ceo')} className="text-left hover:text-afrilink-gold transition-colors">
                    Dr Molefe Mokgatle (CEO)
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('about/gallery')} className="text-left hover:text-afrilink-gold transition-colors">
                    Corporate Gallery
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('about')} className="text-left hover:text-afrilink-gold transition-colors">
                    Strategic Alliances
                  </button>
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
                  <button onClick={() => onNavigate?.('governance/bbee')} className="text-left hover:text-afrilink-gold transition-colors">
                    B-BBEE Verification
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('governance/compliance')} className="text-left hover:text-afrilink-gold transition-colors">
                    CIPC Registration
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('governance/compliance')} className="text-left hover:text-afrilink-gold transition-colors">
                    SARS Tax Pin
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('governance/compliance')} className="text-left hover:text-afrilink-gold transition-colors">
                    King IV Governance
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('governance/good-standing')} className="text-left hover:text-afrilink-gold transition-colors">
                    COIDA Good Standing
                  </button>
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
                  <button onClick={() => onNavigate?.('investments/mining')} className="text-left hover:text-afrilink-gold transition-colors">
                    Mining & Commodities
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('investments/infrastructure')} className="text-left hover:text-afrilink-gold transition-colors">
                    Infrastructure & Civils
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('investments/digital')} className="text-left hover:text-afrilink-gold transition-colors">
                    Digital Engineering
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('investments/human-capital')} className="text-left hover:text-afrilink-gold transition-colors">
                    Human Capital Academy
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('investments/strategic')} className="text-left hover:text-afrilink-gold transition-colors">
                    Strategic Ventures
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('investments')} className="text-afrilink-gold font-semibold hover:underline">
                    All Holdings (6+) →
                  </button>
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
                  <button onClick={() => onNavigate?.('contact')} className="text-white font-semibold hover:text-afrilink-gold hover:underline flex items-center gap-1">
                    <span>Contact Us</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate?.('contact')} className="text-left hover:text-afrilink-gold transition-colors">
                    Head Office Details
                  </button>
                </li>
                <li>
                  <address className="not-italic text-white/80 text-[13px] mt-2 leading-relaxed">
                    {officeAddress.lines.map((line) => (
                      <span key={line} className="block">{line}</span>
                    ))}
                  </address>
                  <a
                    href={officeAddress.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[13px] font-semibold text-afrilink-gold hover:underline"
                  >
                    Open in Google Maps
                    <ArrowUpRight className="w-3 h-3" />
                  </a>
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
                <li className="pt-3">
                  <button
                    onClick={() => onOpenLegal?.('popia')}
                    className="text-left text-white/80 hover:text-afrilink-gold transition-colors block text-[13px]"
                  >
                    Privacy Policy (POPIA)
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => onOpenLegal?.('paia')}
                    className="text-left text-white/80 hover:text-afrilink-gold transition-colors block text-[13px]"
                  >
                    PAIA Manual
                  </button>
                </li>
                <li>
                  <button
                    onClick={() => onOpenLegal?.('terms')}
                    className="text-left text-white/80 hover:text-afrilink-gold transition-colors block text-[13px]"
                  >
                    Terms & Regulatory Disclosures
                  </button>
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

      {/* Sub-footer credit strip on a navy band, inside this footer */}
      <div className="relative z-10" style={{ backgroundColor: 'var(--sh-credit-band)' }}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <CreditStrip />
        </div>
      </div>
    </footer>
  );
}
