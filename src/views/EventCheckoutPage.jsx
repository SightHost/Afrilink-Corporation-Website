// Checkout page (E02-REQ-01, EXPERIENCE.md Flow 1): /events/checkout/?event=<slug>.
// Four steps — Tickets, Delegates, Your details, Review and pay — with a seat
// hold timer. Guest checkout: no account needed (E02-REQ-12). Every control
// comes from src/ui (INV-13). The cart lives in sessionStorage so it survives
// a cancelled PayFast trip while the hold lasts (E02-REQ-28).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Calendar, MapPin } from 'lucide-react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  ConsentField,
  CONSENT_WORDING_VERSION,
  DelegateFields,
  HoldTimer,
  NumberField,
  OrderSummary,
  PayFastButton,
  RadioGroup,
  Spinner,
  Stepper,
  TextInput,
  TicketTypeOption,
  formatCents,
  formatSastDateTime,
} from '../ui/index.js';
import { fetchEvents, holdSeats, submitCheckout, goToPayFast, placeLabel } from '../lib/eventsApi';
import { loadAuthConfig } from '../lib/auth/config.js';
import { createTurnstile } from '../lib/auth/turnstile.js';
import { withBase } from '../lib/paths';
import {
  billingErrors,
  billingPayload,
  emptyCart,
  FULL_DETAILS_ABOVE_CENTS,
  hasBillingAddress,
  holdIsLive,
  loadCart,
  personErrors,
  PHONE_RE,
  saveCart,
  saveReceiptKey,
  sizeDelegates,
} from './checkout/cart.js';

export const STEPS = [
  { id: 'tickets', label: 'Tickets' },
  { id: 'delegates', label: 'Delegates' },
  { id: 'details', label: 'Your details' },
  { id: 'review', label: 'Review and pay' },
];
const ORDER = STEPS.map((s) => s.id);
const SELECTABLE = new Set(['on_sale', 'early_bird', 'few_left']);

export const SOLD_OUT_TEXT = 'Those seats have just gone. Choose again.';
export const HOLD_RELEASED_TEXT = 'Your seats were released after 30 minutes. Choose your tickets again.';

/**
 * Default Turnstile token source: the invisible widget with the site key from
 * /api/config. The client demo (docs/DEMO.md) has no bot check: a placeholder.
 */
function useDefaultTurnstile() {
  const ref = useRef(/** @type {ReturnType<typeof createTurnstile> | null} */ (null));
  useEffect(() => () => void ref.current?.remove(), []);
  return useCallback(async () => {
    if (!ref.current) {
      const cfg = await loadAuthConfig();
      if (cfg.demo) return 'demo';
      ref.current = createTurnstile({ siteKey: cfg.turnstileSiteKey, action: 'checkout' });
    }
    return ref.current.getToken();
  }, []);
}

/** "Step 2 of 4 · Delegates" headings get focus on step change (EXPERIENCE.md Stepper). */
function StepHeading({ children, headingRef }) {
  return (
    <h2 ref={headingRef} tabIndex={-1} className="text-title text-text outline-none mb-4">
      {children}
    </h2>
  );
}

/**
 * Error summary listing each problem as a link to its field (INV-14). A failed
 * Continue moves focus here (tabIndex -1, role="alert" from the danger tone).
 */
function ErrorSummary({ items, summaryRef }) {
  if (!items.length) return null;
  return (
    <Alert ref={summaryRef} tabIndex={-1} tone="danger" title="Check these details" className="mb-6 outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">
      <ul className="list-disc pl-5 space-y-1">
        {items.map(({ id, text }) => (
          <li key={id}>
            <a href={`#${id}`} className="underline">
              {text}
            </a>
          </li>
        ))}
      </ul>
    </Alert>
  );
}

/**
 * @param {{
 *   onOpenLegal?: (kind: string) => void,
 *   getTurnstileToken?: () => Promise<string>,
 *   now?: () => number,
 * }} props
 */
export default function EventCheckoutPage({ onOpenLegal, getTurnstileToken, now = Date.now }) {
  // Read on the client only: the page is prerendered without a URL query
  const [query, setQuery] = useState(/** @type {{ slug: string, resume: string | null } | null} */ (null));
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery({ slug: params.get('event') || '', resume: params.get('resume') });
  }, []);
  const slug = query?.slug ?? '';
  const defaultToken = useDefaultTurnstile();
  const getToken = getTurnstileToken ?? defaultToken;

  const [load, setLoad] = useState({ status: 'loading', event: null, orderLimit: 10 });
  const [cart, setCart] = useState(() => emptyCart(''));
  const [step, setStep] = useState('tickets');
  const [completed, setCompleted] = useState(/** @type {string[]} */ ([]));
  const [alert, setAlert] = useState(/** @type {{ tone: 'danger' | 'warning', text: string } | null} */ (null));
  const [busy, setBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const headingRef = useRef(/** @type {HTMLHeadingElement | null} */ (null));
  const summaryRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  // Bumped by each failed Continue; the effect below then focuses the summary
  const [summaryFocus, setSummaryFocus] = useState(0);
  const firstRender = useRef(true);

  // Load the event; resume at "Review and pay" when coming back from PayFast
  useEffect(() => {
    if (!query) return;
    if (!slug) {
      setLoad({ status: 'missing', event: null, orderLimit: 10 });
      return;
    }
    const saved = loadCart(slug);
    setCart(saved);
    fetchEvents()
      .then(({ upcoming, orderLimit }) => {
        const event = upcoming.find((e) => e.slug === slug);
        setLoad({ status: event ? 'ready' : 'missing', event: event ?? null, orderLimit: orderLimit ?? 10 });
        if (event && query.resume === 'review' && holdIsLive(saved, now()) && saved.delegates.length) {
          setCompleted(['tickets', 'delegates', 'details']);
          setStep('review');
        }
      })
      .catch(() => setLoad({ status: 'error', event: null, orderLimit: 10 }));
  }, [query, slug, now]);

  useEffect(() => {
    if (cart.slug) saveCart(cart);
  }, [cart]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (summaryFocus) summaryRef.current?.focus();
  }, [summaryFocus]);

  /** A failed Continue: show the errors and move focus to their summary (INV-14). */
  const failContinue = () => {
    setShowErrors(true);
    setSummaryFocus((n) => n + 1);
  };

  const update = (/** @type {Partial<import('./checkout/cart.js').Cart>} */ patch) => setCart((c) => ({ ...c, ...patch }));

  const event = load.event;
  const types = event?.ticket_types ?? [];
  const selected = types.find((t) => t.id === cart.ticketTypeId) ?? null;
  const maxQty = selected ? Math.max(1, Math.min(load.orderLimit, selected.remaining)) : 1;

  const goTo = (/** @type {string} */ id) => {
    setShowErrors(false);
    setStep(id);
  };
  const advance = (/** @type {string} */ from) => {
    setCompleted((c) => (c.includes(from) ? c : [...c, from]));
    goTo(ORDER[ORDER.indexOf(from) + 1]);
  };

  /**
   * Back to step 1 with the choice kept (sold out, hold lapsed). The orderId
   * stays in the cart so the next hold replaces (and releases) that order.
   */
  const backToTickets = useCallback((/** @type {string} */ text) => {
    setCart((c) => ({ ...c, holdExpiresAt: null, heldChoice: null }));
    setCompleted([]);
    setAlert({ tone: 'warning', text });
    setShowErrors(false);
    setStep('tickets');
  }, []);

  /** Map an API error to the right recovery. */
  const handleError = (/** @type {any} */ err) => {
    if (err?.code === 'SOLD_OUT') return backToTickets(SOLD_OUT_TEXT);
    if (err?.code === 'BILLING_ADDRESS_REQUIRED' || err?.code === 'INVALID_BILLING_DETAILS') {
      // The server's check is the real one: back to the step that holds the fields
      setAlert({ tone: 'danger', text: err.message });
      setShowErrors(true);
      setStep('details');
      return;
    }
    if (err?.code === 'HOLD_EXPIRED' || err?.code === 'ORDER_NOT_PENDING' || err?.code === 'ORDER_NOT_FOUND') return backToTickets(HOLD_RELEASED_TEXT);
    setAlert({ tone: 'danger', text: err?.message || 'Something went wrong. Please try again.' });
  };

  // ---- Step 1: Tickets ---------------------------------------------------
  const ticketsError = !selected ? 'Choose a ticket type.' : null;

  const continueTickets = async () => {
    if (ticketsError || !selected) return failContinue();
    setShowErrors(true);
    setAlert(null);
    const quantity = Math.min(cart.quantity, maxQty);
    const same = cart.heldChoice && cart.heldChoice.ticketTypeId === selected.id && cart.heldChoice.quantity === quantity;
    if (same && holdIsLive(cart, now())) {
      update({ delegates: sizeDelegates(cart.delegates, quantity) });
      return advance('tickets');
    }
    setBusy(true);
    try {
      let token;
      try {
        token = await getToken();
      } catch {
        setAlert({ tone: 'danger', text: "We couldn't confirm you're a person. Please try again." });
        return;
      }
      // A re-hold (changed choice, or after SOLD_OUT / expiry) names the order
      // it replaces, so the buyer's earlier seats are released, not left held
      const held = await holdSeats({
        lines: [{ ticketTypeId: selected.id, quantity }],
        turnstileToken: token,
        ...(cart.orderId ? { replacesOrderId: cart.orderId } : {}),
      });
      update({
        quantity,
        orderId: held.orderId,
        holdExpiresAt: held.holdExpiresAt,
        heldChoice: { ticketTypeId: selected.id, quantity },
        lines: held.lines,
        totalCents: held.totalCents,
        vatCents: held.vatCents,
        delegates: sizeDelegates(cart.delegates, quantity),
      });
      advance('tickets');
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  // ---- Step 2: Delegates -------------------------------------------------
  const delegateErrors = cart.delegates.map(personErrors);
  const delegateSummary = delegateErrors.flatMap((e, i) =>
    Object.entries(e).map(([field, text]) => ({ id: `delegate-${i}-${field}`, text: `Delegate ${i + 1}: ${text}` }))
  );
  const continueDelegates = () => {
    if (delegateSummary.length) return failContinue();
    if (cart.firstIsBuyer && cart.delegates[0]) {
      const d = cart.delegates[0];
      update({ buyer: { ...cart.buyer, firstName: d.firstName, lastName: d.lastName, email: d.email } });
    }
    advance('delegates');
  };

  // ---- Step 3: Your details ----------------------------------------------
  const buyerErrors = {
    ...personErrors(cart.buyer),
    ...(cart.buyer.phone.trim() && !PHONE_RE.test(cart.buyer.phone.trim()) ? { phone: 'Use digits, spaces and + ( ) - only.' } : {}),
    // Billing details for the tax invoice: the address is required above R 5 000,00 (E02-REQ-40)
    ...billingErrors(cart.billing, cart.totalCents),
    ...(!cart.agreed ? { agreed: 'Accept the terms and the POPIA notice to continue.' } : {}),
  };
  const needsAddress = cart.totalCents > FULL_DETAILS_ABOVE_CENTS;
  const buyerSummary = Object.entries(buyerErrors).map(([field, text]) => ({ id: `buyer-${field}`, text }));
  const continueDetails = () => {
    if (buyerSummary.length) return failContinue();
    advance('details');
  };

  // ---- Step 4: Review and pay --------------------------------------------
  const pay = async () => {
    setAlert(null);
    setBusy(true);
    try {
      const form = await submitCheckout(/** @type {string} */ (cart.orderId), {
        buyer: {
          firstName: cart.buyer.firstName.trim(),
          lastName: cart.buyer.lastName.trim(),
          email: cart.buyer.email.trim(),
          phone: cart.buyer.phone.trim() || null,
          ...billingPayload(cart.billing),
        },
        delegates: cart.delegates.map((d) => ({
          ticketTypeId: /** @type {number} */ (cart.heldChoice?.ticketTypeId ?? cart.ticketTypeId),
          firstName: d.firstName.trim(),
          lastName: d.lastName.trim(),
          email: d.email.trim(),
        })),
        consent: { given: cart.consent, wordingVersion: CONSENT_WORDING_VERSION },
      });
      // Only this browser may show the tax invoice link on the result page (E02-REQ-49)
      if (form.receiptKey) saveReceiptKey(form.orderId, form.receiptKey);
      setRedirecting(true);
      goToPayFast(form);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  // ---- Render ------------------------------------------------------------
  if (load.status === 'loading') {
    return (
      <div className="min-h-screen pt-36 lg:pt-44 pb-24 flex justify-center">
        <Spinner size="lg" label="Loading checkout" />
      </div>
    );
  }
  if (load.status !== 'ready' || !event) {
    return (
      <div className="min-h-screen bg-surface-muted pt-36 lg:pt-44 pb-24 px-4 flex justify-center">
        <Card padding="lg" className="max-w-xl w-full text-center">
          <h1 className="text-title-lg text-text mb-2">This event isn't open for booking</h1>
          <p className="text-body-app text-text-secondary mb-6">
            {load.status === 'error' ? "We couldn't load the event. Please try again." : 'Choose an event from the events page.'}
          </p>
          <Button variant="primary" href={withBase('/events/')}>
            Back to events
          </Button>
        </Card>
      </div>
    );
  }

  const holdLive = holdIsLive(cart, now());
  const summaryLines = cart.lines.map((l) => ({ label: l.name, qty: l.quantity, unitCents: l.unitPriceCents, totalCents: l.lineTotalCents }));
  const stepIndex = ORDER.indexOf(step);

  return (
    <div className="min-h-screen bg-surface-muted pt-32 lg:pt-40 pb-32 lg:pb-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <Button variant="link" href={withBase('/events/')} leadingIcon={<ArrowLeft aria-hidden="true" className="w-4 h-4" />} className="mb-4">
          Back to events
        </Button>
        <h1 className="text-title-lg text-text">Book tickets: {event.title}</h1>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Calendar aria-hidden="true" className="w-4 h-4" />
            {formatSastDateTime(event.starts_at)}
          </span>
          {placeLabel(event) && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="w-4 h-4" />
              {placeLabel(event)}
            </span>
          )}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <Stepper
            steps={STEPS}
            currentId={step}
            completedIds={completed}
            onStepPress={(id) => goTo(id)}
            className="flex-1"
          />
          {holdLive && cart.holdExpiresAt && (
            <HoldTimer key={cart.orderId} expiresAt={cart.holdExpiresAt} now={now} onExpire={() => backToTickets(HOLD_RELEASED_TEXT)} />
          )}
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
          <Card padding="lg" className="min-w-0">
            {alert && (
              <Alert tone={alert.tone} className="mb-6" onDismiss={() => setAlert(null)}>
                {alert.text}
              </Alert>
            )}

            {step === 'tickets' && (
              <section aria-labelledby="checkout-step-heading">
                <StepHeading headingRef={headingRef}>
                  <span id="checkout-step-heading">Choose your tickets</span>
                </StepHeading>
                {showErrors && ticketsError && <ErrorSummary summaryRef={summaryRef} items={[{ id: 'checkout-ticket-types', text: ticketsError }]} />}
                <RadioGroup
                  id="checkout-ticket-types"
                  label="Ticket type"
                  value={cart.ticketTypeId == null ? null : String(cart.ticketTypeId)}
                  onChange={(v) => {
                    const t = types.find((x) => String(x.id) === v);
                    if (t) update({ ticketTypeId: t.id, quantity: Math.max(1, Math.min(cart.quantity, load.orderLimit, t.remaining)) });
                  }}
                  error={showErrors && ticketsError ? ticketsError : undefined}
                  className="space-y-3"
                >
                  {types.map((t) => (
                    <TicketTypeOption
                      key={t.id}
                      ticketType={{ id: t.id, name: t.name, description: t.description, currentPriceCents: t.currentPriceCents ?? t.price_cents, priceCents: t.price_cents }}
                      state={t.state}
                      remaining={t.remaining}
                      earlyBirdEndsAt={t.earlyBirdEndsAt ?? undefined}
                    />
                  ))}
                </RadioGroup>
                {selected && SELECTABLE.has(selected.state) && (
                  <NumberField
                    className="mt-6 max-w-xs"
                    label="How many tickets?"
                    hint={`Up to ${maxQty} in one order.`}
                    value={Math.min(cart.quantity, maxQty)}
                    onChange={(n) => update({ quantity: n })}
                    min={1}
                    max={maxQty}
                  />
                )}
                <div className="mt-8">
                  <Button variant="primary" size="lg" loading={busy} onPress={continueTickets}>
                    Continue
                  </Button>
                </div>
              </section>
            )}

            {step === 'delegates' && (
              <section aria-labelledby="checkout-step-heading">
                <StepHeading headingRef={headingRef}>
                  <span id="checkout-step-heading">Who is attending?</span>
                </StepHeading>
                <p className="text-body-app text-text-secondary mb-6">Each ticket names one person. We email each person their own ticket.</p>
                {showErrors && <ErrorSummary summaryRef={summaryRef} items={delegateSummary} />}
                <div className="space-y-8">
                  {cart.delegates.map((d, i) => (
                    <DelegateFields
                      key={i}
                      index={i}
                      value={d}
                      onChange={(next) => update({ delegates: cart.delegates.map((x, j) => (j === i ? next : x)) })}
                      isBuyer={i === 0 && cart.firstIsBuyer}
                      onIsBuyerChange={i === 0 ? (v) => update({ firstIsBuyer: v }) : undefined}
                      errors={showErrors ? delegateErrors[i] : undefined}
                    />
                  ))}
                </div>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Button variant="outline" onPress={() => goTo('tickets')}>
                    Back
                  </Button>
                  <Button variant="primary" size="lg" onPress={continueDelegates}>
                    Continue
                  </Button>
                </div>
              </section>
            )}

            {step === 'details' && (
              <section aria-labelledby="checkout-step-heading">
                <StepHeading headingRef={headingRef}>
                  <span id="checkout-step-heading">Your details</span>
                </StepHeading>
                <p className="text-body-app text-text-secondary mb-6">We send the order confirmation to you, the buyer.</p>
                {showErrors && <ErrorSummary summaryRef={summaryRef} items={buyerSummary} />}
                <fieldset className="space-y-4">
                  <legend className="sr-only">Buyer</legend>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextInput id="buyer-firstName" label="First name" autoComplete="given-name" isRequired value={cart.buyer.firstName}
                      onChange={(v) => update({ buyer: { ...cart.buyer, firstName: v } })} error={showErrors ? buyerErrors.firstName : undefined} />
                    <TextInput id="buyer-lastName" label="Last name" autoComplete="family-name" isRequired value={cart.buyer.lastName}
                      onChange={(v) => update({ buyer: { ...cart.buyer, lastName: v } })} error={showErrors ? buyerErrors.lastName : undefined} />
                  </div>
                  <TextInput id="buyer-email" type="email" label="Email" autoComplete="email" isRequired value={cart.buyer.email}
                    onChange={(v) => update({ buyer: { ...cart.buyer, email: v } })} error={showErrors ? buyerErrors.email : undefined} />
                  <TextInput id="buyer-phone" type="tel" label="Mobile (optional)" autoComplete="tel" value={cart.buyer.phone}
                    onChange={(v) => update({ buyer: { ...cart.buyer, phone: v } })} error={showErrors ? buyerErrors.phone : undefined} />
                </fieldset>
                <fieldset className="mt-8 space-y-4">
                  <legend className="text-title-sm text-text">Tax invoice details</legend>
                  <p className="text-body-sm text-text-secondary">
                    {needsAddress
                      ? 'Orders above R 5 000,00 need your billing address on the tax invoice.'
                      : 'Optional. If you add an address, fill in the street, city and postal code.'}
                  </p>
                  <TextInput id="buyer-billingLine1" label={needsAddress ? 'Street address' : 'Street address (optional)'} autoComplete="billing address-line1" isRequired={needsAddress} value={cart.billing.line1}
                    onChange={(v) => update({ billing: { ...cart.billing, line1: v } })} error={showErrors ? buyerErrors.billingLine1 : undefined} />
                  <TextInput id="buyer-billingLine2" label="Suburb or building (optional)" autoComplete="billing address-line2" value={cart.billing.line2}
                    onChange={(v) => update({ billing: { ...cart.billing, line2: v } })} error={showErrors ? buyerErrors.billingLine2 : undefined} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextInput id="buyer-billingCity" label={needsAddress ? 'City or town' : 'City or town (optional)'} autoComplete="billing address-level2" isRequired={needsAddress} value={cart.billing.city}
                      onChange={(v) => update({ billing: { ...cart.billing, city: v } })} error={showErrors ? buyerErrors.billingCity : undefined} />
                    <TextInput id="buyer-billingPostalCode" label={needsAddress ? 'Postal code' : 'Postal code (optional)'} autoComplete="billing postal-code" isRequired={needsAddress} value={cart.billing.postalCode}
                      onChange={(v) => update({ billing: { ...cart.billing, postalCode: v } })} error={showErrors ? buyerErrors.billingPostalCode : undefined} />
                  </div>
                  <TextInput id="buyer-billingVatNumber" label="VAT number (optional)" hint="Only if you are a VAT vendor. 10 digits, starting with 4." inputMode="numeric" value={cart.billing.vatNumber}
                    onChange={(v) => update({ billing: { ...cart.billing, vatNumber: v } })} error={showErrors ? buyerErrors.billingVatNumber : undefined} />
                </fieldset>
                <div className="mt-6 space-y-2">
                  <ConsentField wordingVersion={CONSENT_WORDING_VERSION} checked={cart.consent} onChange={(v) => update({ consent: v })} />
                  <Checkbox id="buyer-agreed" isSelected={cart.agreed} onChange={(v) => update({ agreed: v })} isInvalid={showErrors && Boolean(buyerErrors.agreed)}>
                    <span className="text-body-app text-text">
                      I agree to the{' '}
                      <Button variant="link" onPress={() => onOpenLegal?.('terms')}>Terms &amp; Conditions</Button>{' '}
                      and consent to my details being processed under the{' '}
                      <Button variant="link" onPress={() => onOpenLegal?.('popia')}>POPIA Privacy Notice</Button>.
                    </span>
                  </Checkbox>
                  {showErrors && buyerErrors.agreed && <p className="text-body-sm text-status-danger-fg">{buyerErrors.agreed}</p>}
                </div>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Button variant="outline" onPress={() => goTo('delegates')}>
                    Back
                  </Button>
                  <Button variant="primary" size="lg" onPress={continueDetails}>
                    Continue
                  </Button>
                </div>
              </section>
            )}

            {step === 'review' && (
              <section aria-labelledby="checkout-step-heading">
                <StepHeading headingRef={headingRef}>
                  <span id="checkout-step-heading">Review and pay</span>
                </StepHeading>
                <div className="lg:hidden mb-6">
                  <OrderSummary lines={summaryLines} vatCents={cart.vatCents} totalCents={cart.totalCents} mode="checkout" headingLevel={3} />
                </div>
                <h3 className="text-title-sm text-text mb-2">Delegates</h3>
                <ul className="mb-6 space-y-1 text-body-app text-text-secondary">
                  {cart.delegates.map((d, i) => (
                    <li key={i}>
                      {d.firstName} {d.lastName} · {d.email}
                    </li>
                  ))}
                </ul>
                <h3 className="text-title-sm text-text mb-2">Buyer</h3>
                <p className="mb-6 text-body-app text-text-secondary">
                  {cart.buyer.firstName} {cart.buyer.lastName} · {cart.buyer.email}
                  {hasBillingAddress(cart.billing) && (
                    <span className="block">
                      {[cart.billing.line1, cart.billing.line2, cart.billing.city, cart.billing.postalCode].map((v) => v.trim()).filter(Boolean).join(', ')}
                    </span>
                  )}
                  {cart.billing.vatNumber.trim() && <span className="block">VAT number {cart.billing.vatNumber.trim()}</span>}
                </p>
                <p className="mb-6 text-body-sm text-text-muted">
                  You'll pay on PayFast's secure page. Afrilink never sees your card details. Prices include VAT; there is no booking fee.
                </p>
                <div className="flex flex-wrap gap-3 items-center">
                  <Button variant="outline" onPress={() => goTo('details')}>
                    Back
                  </Button>
                </div>
                <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border-subtle bg-surface p-4 lg:static lg:mt-6 lg:border-0 lg:p-0">
                  <PayFastButton amountCents={cart.totalCents} isRedirecting={redirecting || busy} onPress={pay} fullWidth />
                </div>
              </section>
            )}
          </Card>

          <aside className="hidden lg:block lg:sticky lg:top-32" aria-label="Order summary">
            {summaryLines.length > 0 && stepIndex > 0 ? (
              <OrderSummary lines={summaryLines} vatCents={cart.vatCents} totalCents={cart.totalCents} mode="checkout" headingLevel={2} />
            ) : (
              <Card variant="muted" padding="md">
                <p className="text-body-sm text-text-secondary">
                  {selected ? `${Math.min(cart.quantity, maxQty)} × ${selected.name} at ${formatCents(selected.currentPriceCents ?? selected.price_cents)}` : 'Choose your tickets to see the total.'}
                </p>
              </Card>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
