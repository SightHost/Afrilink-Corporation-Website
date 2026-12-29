// @ts-check
// Email template registry (AD-14). The key is the email_outbox `template`
// value; each template module exports `render(data, { siteUrl })` returning
// `{ subject, html, text? }`. Later epics add their templates here.

import * as ticketConfirmation from './ticket-confirmation.js';
import * as delegateTicket from './delegate-ticket.js';
import * as financeAlert from './finance-alert.js';
import * as taxInvoice from './tax-invoice.js';

/**
 * @typedef {object} EmailTemplate
 * @property {(data: any, options: { siteUrl: string }) => { subject: string, html: string, text?: string }} render
 */

/** @type {Readonly<Record<string, EmailTemplate>>} */
export const templates = Object.freeze({
  // Kept for outbox rows queued before E02 (complete_order)
  [ticketConfirmation.key]: ticketConfirmation,
  [delegateTicket.key]: delegateTicket,
  [financeAlert.key]: financeAlert,
  [taxInvoice.key]: taxInvoice,
});

/**
 * @param {string} key outbox `template` value
 * @returns {EmailTemplate | null}
 */
export function getTemplate(key) {
  return Object.hasOwn(templates, key) ? templates[key] : null;
}
