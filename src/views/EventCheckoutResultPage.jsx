import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, XCircle, Ticket } from 'lucide-react';
import { fetchOrder, fetchOrderInvoice, formatEventDate, formatZAR } from '../lib/eventsApi';
import { withBase } from '../lib/paths';
import { Button, Card, DocumentLink, Spinner } from '../ui/index.js';
import { clearCart, loadReceiptKey } from './checkout/cart.js';

export const INVOICE_EMAILED_TEXT = 'We email the tax invoice to the buyer as soon as it is ready.';
export const INVOICE_UNAVAILABLE_TEXT = 'Your tax invoice is not ready yet. We will send it to the buyer by email.';
export const INVOICE_PREPARING_TEXT = 'Preparing your tax invoice…';
/** How often the result page asks for the invoice before it falls back to "we email it". */
const INVOICE_ATTEMPTS = 8;

export const CANCELLED_TEXT = "Payment not completed. You weren't charged.";

/** Name the link after its delegate: "Thandi Mokoena's ticket" (EXPERIENCE.md voice). */
export const ticketLabel = (/** @type {string | null} */ name, /** @type {number} */ i) => (name ? `${name}'s ticket` : `Ticket ${i + 1}`);

// PayFast sends the buyer back here. The page never trusts the redirect itself:
// it asks the server, which only marks an order paid after PayFast's ITN.
export default function EventCheckoutResultPage({ variant, onNavigate, now = Date.now, pollMs = 2500 }) {
  const [order, setOrder] = useState(null);
  const [phase, setPhase] = useState('loading'); // loading | paid | waiting | cancelled | unknown

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('order');
    if (!id) {
      setPhase(variant === 'cancelled' ? 'cancelled' : 'unknown');
      return;
    }
    let attempts = 0;
    let timer;
    let stopped = false;
    const poll = async () => {
      attempts += 1;
      try {
        const o = await fetchOrder(id);
        if (stopped) return;
        setOrder(o);
        if (o.status === 'paid') {
          if (o.eventSlug) clearCart(o.eventSlug); // the cart is done with (E02-REQ-27)
          return setPhase('paid');
        }
        if (variant === 'cancelled' || o.status === 'failed' || o.status === 'expired') return setPhase('cancelled');
        // PayFast's notification can arrive a few seconds after the redirect
        setPhase('waiting');
        if (attempts < 12) timer = setTimeout(poll, pollMs);
      } catch {
        if (!stopped) setPhase(variant === 'cancelled' ? 'cancelled' : 'unknown');
      }
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [variant, pollMs]);

  // The tax invoice link (E02-REQ-49). Only the browser that paid holds the
  // receipt key; anyone else who opens this page is told it comes by email.
  const [invoice, setInvoice] = useState(/** @type {{ status: 'preparing' } | { status: 'emailed' } | { status: 'unavailable' } | { status: 'ready', number: string, url: string, sizeBytes: number } | null} */ (null));
  const paidOrderId = phase === 'paid' ? order?.id : null;
  useEffect(() => {
    if (!paidOrderId) return;
    const key = loadReceiptKey(paidOrderId);
    if (!key) {
      setInvoice({ status: 'emailed' });
      return;
    }
    let attempts = 0;
    let timer;
    let stopped = false;
    setInvoice({ status: 'preparing' });
    const poll = async () => {
      attempts += 1;
      try {
        const inv = await fetchOrderInvoice(paidOrderId, key);
        if (stopped) return;
        if (inv.status === 'ready') return setInvoice(inv);
        if (inv.status === 'unavailable') return setInvoice({ status: 'unavailable' });
        if (attempts < INVOICE_ATTEMPTS) timer = setTimeout(poll, pollMs);
        else setInvoice({ status: 'emailed' });
      } catch {
        if (!stopped) setInvoice({ status: 'emailed' });
      }
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [paidOrderId, pollMs]);

  const card = 'max-w-xl w-full p-8 sm:p-10 text-center';
  const holdLive = Boolean(order && order.status === 'pending' && order.holdExpiresAt && Date.parse(order.holdExpiresAt) > now() && order.eventSlug);
  const delegateTickets = order?.delegateTickets ?? (order?.tickets ?? []).map((id) => ({ id, holderName: null }));

  return (
    <div className="min-h-screen bg-surface-muted pt-36 lg:pt-44 pb-24 px-4 flex justify-center">
      {phase === 'loading' && (
        <Card className={card}>
          <Spinner size="lg" label="Checking your order" />
          <p className="mt-4 text-body-app text-text-muted">Checking your order…</p>
        </Card>
      )}

      {phase === 'paid' && order && (
        <Card className={card}>
          <CheckCircle2 aria-hidden="true" className="w-14 h-14 text-status-success-fg mx-auto mb-4" />
          <h1 className="text-title-lg text-text mb-2">You're booked</h1>
          <p className="text-body-app text-text-secondary mb-6">
            Payment received for <strong>{order.quantity} × {order.ticketType}</strong> ({formatZAR(order.amountCents)}). Each person gets their own ticket by email too.
          </p>
          {order.event && (
            <div className="rounded-md bg-surface-muted p-4 mb-6 text-left">
              <div className="font-semibold text-text">{order.event.title}</div>
              <div className="text-body-sm text-text-muted">{formatEventDate(order.event.starts_at)}</div>
            </div>
          )}
          <ul className="space-y-2 mb-4 text-left">
            {delegateTickets.map((t, i) => (
              <li key={t.id}>
                <Button
                  variant="outline"
                  fullWidth
                  href={withBase(`/events/ticket/?id=${t.id}`)}
                  leadingIcon={<Ticket aria-hidden="true" className="w-4 h-4" />}
                  className="justify-between"
                >
                  {ticketLabel(t.holderName, i)}
                </Button>
              </li>
            ))}
          </ul>
          <div className="mb-8 text-left" aria-live="polite">
            {invoice?.status === 'ready' && (
              <DocumentLink href={withBase(invoice.url)} label={`Tax invoice ${invoice.number}`} sizeBytes={invoice.sizeBytes} fullWidth className="justify-start" />
            )}
            {invoice?.status === 'preparing' && <p className="text-body-sm text-text-muted">{INVOICE_PREPARING_TEXT}</p>}
            {invoice?.status === 'unavailable' && <p className="text-body-sm text-text-muted">{INVOICE_UNAVAILABLE_TEXT}</p>}
            {invoice?.status === 'emailed' && <p className="text-body-sm text-text-muted">{INVOICE_EMAILED_TEXT}</p>}
          </div>
          <Button variant="outline" onPress={() => onNavigate?.('events')}>
            Back to events
          </Button>
        </Card>
      )}

      {phase === 'waiting' && (
        <Card className={card}>
          <Clock aria-hidden="true" className="w-14 h-14 text-text-link mx-auto mb-4" />
          <h1 className="text-title-lg text-text mb-2">Confirming your payment</h1>
          <p className="text-body-app text-text-secondary mb-2">We're waiting for PayFast to confirm your payment. This usually takes a few seconds.</p>
          <p className="text-body-sm text-text-muted mb-8">
            You can close this page. Tickets are emailed as soon as payment is confirmed. If they haven't arrived within an hour, contact us with reference <span className="font-mono">{order?.id}</span>.
          </p>
          <Button variant="outline" onPress={() => window.location.reload()}>
            Check again
          </Button>
        </Card>
      )}

      {phase === 'cancelled' && (
        <Card className={card}>
          <XCircle aria-hidden="true" className="w-14 h-14 text-text-muted mx-auto mb-4" />
          <h1 className="text-title-lg text-text mb-2">{CANCELLED_TEXT}</h1>
          {holdLive ? (
            <>
              <p className="text-body-app text-text-secondary mb-8">Your seats are still held, and your details are saved. You can go back and pay.</p>
              <Button variant="primary" href={withBase(`/events/checkout/?event=${encodeURIComponent(order.eventSlug)}&resume=review`)}>
                Back to your tickets choice
              </Button>
            </>
          ) : (
            <>
              <p className="text-body-app text-text-secondary mb-8">Your seats have been released.</p>
              <Button variant="primary" onPress={() => onNavigate?.('events')}>
                Back to events
              </Button>
            </>
          )}
        </Card>
      )}

      {phase === 'unknown' && (
        <Card className={card}>
          <XCircle aria-hidden="true" className="w-14 h-14 text-text-muted mx-auto mb-4" />
          <h1 className="text-title-lg text-text mb-2">Order not found</h1>
          <p className="text-body-app text-text-secondary mb-8">We couldn't find this order. If you were charged, contact us and we'll sort it out.</p>
          <Button variant="primary" onPress={() => onNavigate?.('contact')}>
            Contact us
          </Button>
        </Card>
      )}
    </div>
  );
}
