import React from 'react';
import { siteConfig } from '../config/site';

// Build year, fixed at build time by `vite.define` in astro.config.mjs
const YEAR = import.meta.env.BUILD_YEAR;

const DEVELOPER_URL = 'https://www.sighthost.online/services/website-design';

// Official SightHost favicon, white version for this dark footer. Inlined from
// the brand pack so it needs no file and makes no request.
const SIGHTHOST_MARK_WHITE =
  'data:image/png;base64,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';

// Sub-footer credit strip: company identity on the left, developer credit on
// the right. Static markup only. Colours come from --sh-credit-* custom
// properties on the parent footer (see index.css).
export default function CreditStrip() {
  const { legalName, registrationNumber } = siteConfig;

  return (
    <div className="sh-credit">
      <p className="sh-credit__id">
        © {YEAR} {legalName}
        {registrationNumber ? ` · Reg. ${registrationNumber}` : null}
      </p>
      <p className="sh-credit__dev">
        <span>Developed by</span>
        <a
          className="sh-credit__link"
          href={DEVELOPER_URL}
          target="_blank"
          rel="nofollow noopener"
        >
          <img className="sh-credit__mark" width="20" height="20" alt="" src={SIGHTHOST_MARK_WHITE} />
          SightHost (Pty) Ltd
        </a>
      </p>
    </div>
  );
}
