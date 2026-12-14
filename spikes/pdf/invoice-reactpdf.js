// Spike S3, path B: the same sample invoice as a @react-pdf/renderer v4
// document, following the structure of SightHost's InvoicePdfDocument.tsx
// (Document > Page > View/Text with StyleSheet). Plain createElement so it
// bundles without a JSX step. Shared by the workerd attempt and the Node
// render that produces the sample PDF.

import React from 'react';
import { Document, Page, Text, View, StyleSheet, Font } from '@react-pdf/renderer';
import { formatCents, formatDate } from '../../worker/pdf/money.js';

const h = React.createElement;

export function registerJakarta(regularSrc, boldSrc) {
  Font.register({
    family: 'Plus Jakarta Sans',
    fonts: [
      { src: regularSrc, fontWeight: 400 },
      { src: boldSrc, fontWeight: 700 },
    ],
  });
}

const s = StyleSheet.create({
  page: { padding: 48, fontSize: 9, color: '#040922' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  supplier: { fontSize: 13, fontWeight: 700 },
  title: { fontSize: 20, fontWeight: 700, textAlign: 'right' },
  muted: { color: '#4a5463', fontSize: 8.5 },
  small: { fontSize: 8.5 },
  bold: { fontWeight: 700 },
  hr: { borderBottomWidth: 0.6, borderBottomColor: '#d1d5db', marginVertical: 12 },
  th: { flexDirection: 'row', backgroundColor: '#f2f4f7', paddingVertical: 4, paddingHorizontal: 6, fontWeight: 700 },
  tr: { flexDirection: 'row', paddingVertical: 6, paddingHorizontal: 6, borderBottomWidth: 0.6, borderBottomColor: '#d1d5db' },
  cDesc: { width: '50%' },
  cNum: { width: '12.5%', textAlign: 'right' },
  totals: { marginTop: 8, alignSelf: 'flex-end', width: 220 },
  footer: { position: 'absolute', bottom: 40, left: 48, right: 48, color: '#4a5463', fontSize: 7.5 },
});

export function InvoiceDocument({ doc, family = 'Helvetica' }) {
  const page = { ...s.page, fontFamily: family };
  const t = (style, ...c) => h(Text, { style }, ...c);
  const rate = doc.lines[0].vat_rate_bp / 100;
  return h(
    Document,
    { title: `Tax Invoice ${doc.number}`, author: doc.supplier.legal_name, creationDate: new Date(doc.issued_at) },
    h(
      Page,
      { size: 'A4', style: page },
      h(
        View,
        { style: s.row },
        h(
          View,
          null,
          t(s.supplier, doc.supplier.legal_name),
          ...doc.supplier.address_lines.map((l) => t(s.muted, l)),
          t(s.small, `VAT number: ${doc.supplier.vat_number}`),
          t(s.muted, `Company registration: ${doc.supplier.registration_number}`)
        ),
        h(
          View,
          null,
          t(s.title, 'Tax Invoice'),
          t({ ...s.small, textAlign: 'right' }, `Invoice number  ${doc.number}`),
          t({ ...s.small, textAlign: 'right' }, `Date of issue  ${formatDate(doc.issued_at)}`),
          t({ ...s.small, textAlign: 'right' }, `Order  ${doc.order_ref}`),
          t({ ...s.small, textAlign: 'right' }, `Payment reference  ${doc.payment_ref}`)
        )
      ),
      h(View, { style: s.hr }),
      t(s.muted, 'Bill to'),
      t({ fontSize: 10, fontWeight: 700 }, doc.buyer.name),
      ...(doc.buyer.address_lines ?? []).map((l) => t(s.small, l)),
      doc.buyer.vat_number ? t(s.small, `Buyer VAT number: ${doc.buyer.vat_number}`) : null,
      h(View, { style: { height: 14 } }),
      h(
        View,
        { style: s.th },
        t(s.cDesc, 'Description'),
        t(s.cNum, 'Qty'),
        t(s.cNum, 'Unit price'),
        t(s.cNum, 'VAT'),
        t(s.cNum, 'Amount')
      ),
      ...doc.lines.map((l) =>
        h(
          View,
          { style: s.tr, key: l.description },
          t(s.cDesc, l.description),
          t(s.cNum, String(l.quantity)),
          t(s.cNum, formatCents(l.unit_gross_cents)),
          t(s.cNum, formatCents(l.vat_cents)),
          t(s.cNum, formatCents(l.gross_cents))
        )
      ),
      h(
        View,
        { style: s.totals },
        h(View, { style: s.row }, t(null, 'Total excluding VAT'), t(null, formatCents(doc.totals.gross_cents - doc.totals.vat_cents))),
        h(View, { style: s.row }, t(null, `VAT at ${rate}%`), t(null, formatCents(doc.totals.vat_cents))),
        h(View, { style: s.row }, t(s.bold, 'Total including VAT'), t(s.bold, formatCents(doc.totals.gross_cents)))
      ),
      t(s.footer, 'All prices include VAT. This tax invoice was issued when payment was received.')
    )
  );
}
