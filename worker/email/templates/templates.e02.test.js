// delegate-ticket and finance-alert templates (E02-REQ-26, AD-10, INV-15).
import { describe, expect, it } from 'vitest';
import { getTemplate } from './index.js';

const DATA = {
  delegate: { first_name: 'Thandi', last_name: 'Mokoena' },
  event: { title: 'Afrilink <Summit>', starts_at: '2027-03-14T07:00:00Z', venue: 'Sandton', city: 'Johannesburg' },
  ticket_type: { name: 'Early-bird delegate' },
  ticket: { id: 'eeeeeeee-0000-4000-8000-000000000001' },
  order: { id: '11111111-1111-4111-8111-111111111111' },
};

describe('delegate-ticket', () => {
  it('is registered beside ticket-confirmation', () => {
    expect(getTemplate('delegate-ticket')).toBeTruthy();
    expect(getTemplate('ticket-confirmation')).toBeTruthy();
    expect(getTemplate('finance-alert')).toBeTruthy();
  });

  it('names the event, links this ticket and shows the SAST time', () => {
    const { subject, html, text } = getTemplate('delegate-ticket').render(DATA, { siteUrl: 'https://afrilinkcorp.test/' });
    expect(subject).toBe('Your ticket for Afrilink <Summit>');
    expect(html).toContain('https://afrilinkcorp.test/events/ticket/?id=eeeeeeee-0000-4000-8000-000000000001');
    expect(html).toContain('Afrilink &lt;Summit&gt;');
    expect(html).not.toContain('<Summit>');
    expect(html).toContain('09:00 SAST');
    expect(text).toContain('Sunday, 14 March 2027, 09:00 SAST');
    expect(text).toContain('Thandi Mokoena');
  });
});

describe('finance-alert', () => {
  it('carries ids only and names the kind in the subject', () => {
    const { subject, html, text } = getTemplate('finance-alert').render(
      { kind: 'itn_source_ip', order_id: DATA.order.id, notice_id: 'n-1', source_ip: '203.0.113.9' },
      { siteUrl: 'https://afrilinkcorp.test' }
    );
    expect(subject).toBe('PayFast notice needs a look (itn_source_ip)');
    expect(html).toContain(DATA.order.id);
    expect(text).toContain('Source IP: 203.0.113.9');
    expect(text).toContain('PAYFAST_ITN_SOURCE_RANGES');
  });
});
