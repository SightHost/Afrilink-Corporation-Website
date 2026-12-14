import React from 'react';
import { ArrowRight, UserCheck } from 'lucide-react';
import { boardMembers, ceoProfile } from '../data/corporateData';
import { Button } from '../ui/index.js';

export default function BoardOfDirectors({ onNavigate }) {
  return (
    <section id="board" className="mb-20" aria-labelledby="board-heading">
      <div className="max-w-2xl mb-12">
        <span className="text-xs uppercase tracking-widest font-bold text-afrilink-orange-strong">Governance & Stewardship</span>
        <h2 id="board-heading" className="font-heading text-3xl sm:text-4xl font-semibold text-afrilink-fg mt-1 mb-3">
          Board of Directors
        </h2>
        <p className="text-afrilink-fg-60 text-base">
          Independent oversight and disciplined capital allocation adhering to the King IV corporate governance code.
        </p>
      </div>

      <div className={boardMembers.length > 0 ? "grid grid-cols-1 md:grid-cols-2 gap-8" : "max-w-3xl"}>
        {/* Dr Mokgatle as Chairman & CEO */}
        <div className="bg-afrilink-surface rounded-2xl p-8 border border-afrilink-grey-light shadow-card hover:shadow-card-hover transition-all flex flex-col sm:flex-row gap-6">
          <img
            src={ceoProfile.image}
            alt="Dr Molefe Mokgatle"
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl object-cover object-top shrink-0 border border-afrilink-orange/30"
            loading="lazy"
          />
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-afrilink-orange-strong">
              Board Chairman & CEO
            </span>
            <h3 className="font-heading text-2xl font-semibold text-afrilink-fg mt-1">
              Dr Molefe M.D. Mokgatle
            </h3>
            <p className="text-xs text-afrilink-fg-60 mt-1 mb-3">
              DBA (Paris) · MBA (Cardiff) · M.A. (London) · Cert. Dir (SA)
            </p>
            <p className="text-afrilink-fg-80 text-sm leading-relaxed mb-4">
              Over 39 years steering large-scale commercial strategy and restructuring across blue-chip multinationals including SABC, AfriSam, Aveng Grinaker-LTA, and Nedbank.
            </p>
            <Button
              variant="plain"
              onPress={() => onNavigate('about/ceo')}
              className="text-xs font-bold text-afrilink-orange-strong hover:underline flex items-center gap-1"
            >
              Read Full Executive Profile <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Additional Directors */}
        {boardMembers.map((member, idx) => (
          <div
            key={idx}
            className="bg-afrilink-surface rounded-2xl p-8 border border-afrilink-grey-light shadow-card hover:shadow-card-hover transition-all flex flex-col sm:flex-row gap-6"
          >
            <img
              src={member.image}
              alt={member.name}
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl object-cover object-top shrink-0 border border-afrilink-orange/30"
              loading="lazy"
            />
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-afrilink-orange-strong">
                Executive Director
              </span>
              <h3 className="font-heading text-2xl font-semibold text-afrilink-fg mt-1">
                {member.name}
              </h3>
              <p className="text-xs text-afrilink-fg-60 mt-1 mb-3">
                {member.credentials}
              </p>
              <p className="text-afrilink-fg-80 text-sm leading-relaxed">
                {member.bio}
              </p>
              <div className="mt-4 pt-3 border-t border-afrilink-grey-light text-xs font-semibold text-afrilink-fg flex items-center gap-2">
                <UserCheck className="w-3.5 h-3.5 text-afrilink-orange" />
                <span>{member.experience}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
