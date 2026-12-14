// @ts-check
// Email template registry (AD-14). The key is the email_outbox `template`
// value; each template module exports `render(data, { siteUrl })` returning
// `{ subject, html, text? }`. Later epics add their templates here.

import * as ticketConfirmation from './ticket-confirmation.js';

/**
 * @typedef {object} EmailTemplate
 * @property {(data: any, options: { siteUrl: string }) => { subject: string, html: string, text?: string }} render
 */

/** @type {Readonly<Record<string, EmailTemplate>>} */
export const templates = Object.freeze({
  [ticketConfirmation.key]: ticketConfirmation,
});

/**
 * @param {string} key outbox `template` value
 * @returns {EmailTemplate | null}
 */
export function getTemplate(key) {
  return Object.hasOwn(templates, key) ? templates[key] : null;
}
