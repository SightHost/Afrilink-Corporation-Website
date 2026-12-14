import React, { useMemo, useState } from 'react';
import { X, Minus, Plus, Calendar, MapPin, Lock, Loader2 } from 'lucide-react';
import CTAButton from './CTAButton';
import { Alert, Button, Checkbox, Dialog, Radio, RadioGroup, TextInput } from '../ui/index.js';
import { formatZAR, formatEventDate, formatEventTime, placeLabel, startCheckout } from '../lib/eventsApi';

export default function BookingModal({ event, onClose, onOpenLegal }) {
  const available = event.ticket_types.filter((t) => t.remaining > 0);
  const [typeId, setTypeId] = useState(available[0]?.id ?? null);
  const [quantity, setQuantity] = useState(1);
  const [form, setForm] = useState({ name: '', email: '', phone: '' });
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const selected = event.ticket_types.find((t) => t.id === typeId);
  const maxQty = Math.min(10, selected?.remaining ?? 0);
  const total = useMemo(() => (selected ? selected.price_cents * quantity : 0), [selected, quantity]);

  const chooseType = (t) => {
    setTypeId(t.id);
    setQuantity((q) => Math.max(1, Math.min(q, Math.min(10, t.remaining))));
  };

  const update = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!selected) return setError('Please choose a ticket type.');
    if (!agreed) return setError('Please accept the terms to continue.');
    setSubmitting(true);
    try {
      await startCheckout({ ticketTypeId: selected.id, quantity, ...form });
      // Browser is now navigating to PayFast; keep the spinner showing
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  const labelClass = 'block text-xs font-semibold text-afrilink-fg-80 mb-1';

  return (
    <Dialog
      isOpen
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      isDismissable={!submitting}
      isKeyboardDismissDisabled={submitting}
      overlayClassName="items-end sm:items-center bg-afrilink-navy/70 p-0 sm:p-4"
      className="max-w-none sm:max-w-2xl max-h-[95vh] overflow-y-auto bg-afrilink-surface rounded-none rounded-t-2xl sm:rounded-2xl shadow-card-hover"
      aria-labelledby="booking-title"
    >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-afrilink-navy text-white px-6 py-5 flex items-start justify-between gap-4">
          <div>
            <div className="text-afrilink-gold text-[13px] font-semibold mb-1">Book tickets</div>
            <h2 id="booking-title" className="font-heading text-xl sm:text-2xl font-semibold leading-tight">{event.title}</h2>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/75">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-afrilink-orange" />
                {formatEventDate(event.starts_at)} · {formatEventTime(event.starts_at)}
              </span>
              {placeLabel(event) && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-afrilink-orange" />
                  {placeLabel(event)}
                </span>
              )}
            </div>
          </div>
          <Button
            variant="plain"
            onPress={onClose}
            isDisabled={submitting}
            className="p-2 rounded-full hover:bg-white/10 transition-colors shrink-0 data-[focus-visible]:outline-focus-ring-inverse"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Ticket types */}
          <fieldset>
            <legend id="booking-ticket-legend" className="text-sm font-semibold text-afrilink-fg mb-3">1. Choose your ticket</legend>
            <RadioGroup
              name="ticketType"
              aria-labelledby="booking-ticket-legend"
              value={typeId == null ? null : String(typeId)}
              onChange={(v) => {
                const t = event.ticket_types.find((tt) => String(tt.id) === v);
                if (t) chooseType(t);
              }}
              className="space-y-2.5"
            >
              {event.ticket_types.map((t) => {
                const soldOut = t.remaining <= 0;
                return (
                  <Radio
                    key={t.id}
                    value={String(t.id)}
                    isDisabled={soldOut}
                    dotClassName="mt-0.5"
                    className={`flex items-start gap-3 rounded-lg border p-4 transition-colors ${
                      soldOut
                        ? 'border-afrilink-grey-light bg-afrilink-cream/40 opacity-60 cursor-not-allowed'
                        : typeId === t.id
                          ? 'border-afrilink-orange bg-afrilink-butter/40 cursor-pointer'
                          : 'border-afrilink-grey hover:border-afrilink-orange/60 cursor-pointer'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-semibold text-afrilink-fg">{t.name}</span>
                        <span className="font-bold text-afrilink-fg whitespace-nowrap">{formatZAR(t.price_cents)}</span>
                      </div>
                      {t.description && <p className="text-sm text-afrilink-fg-60 mt-0.5">{t.description}</p>}
                      <p className={`text-xs font-semibold mt-1 ${soldOut ? 'text-afrilink-fg-60' : t.remaining <= 20 ? 'text-afrilink-orange-strong' : 'text-afrilink-fg-60'}`}>
                        {!t.salesOpen ? 'Sales closed' : soldOut ? 'Sold out' : t.remaining <= 20 ? `Only ${t.remaining} left` : 'Available'}
                      </p>
                    </div>
                  </Radio>
                );
              })}
            </RadioGroup>
          </fieldset>

          {/* Quantity */}
          {selected && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-semibold text-afrilink-fg">2. How many?</span>
              <div className="flex items-center gap-3">
                <Button
                  variant="plain"
                  type="button"
                  onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                  isDisabled={quantity <= 1}
                  className="w-9 h-9 rounded-full border border-afrilink-grey flex items-center justify-center hover:border-afrilink-orange disabled:opacity-40"
                  aria-label="Fewer tickets"
                >
                  <Minus className="w-4 h-4" />
                </Button>
                <span className="w-8 text-center text-lg font-bold" aria-live="polite">{quantity}</span>
                <Button
                  variant="plain"
                  type="button"
                  onPress={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  isDisabled={quantity >= maxQty}
                  className="w-9 h-9 rounded-full border border-afrilink-grey flex items-center justify-center hover:border-afrilink-orange disabled:opacity-40"
                  aria-label="More tickets"
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* Buyer details */}
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-afrilink-fg mb-3">3. Your details</legend>
            <TextInput
              id="bk-name"
              name="name"
              label="Full name"
              labelClassName={labelClass}
              isRequired
              autoComplete="name"
              value={form.name}
              onChange={update('name')}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextInput
                id="bk-email"
                name="email"
                type="email"
                label="Email (tickets are sent here)"
                labelClassName={labelClass}
                isRequired
                autoComplete="email"
                value={form.email}
                onChange={update('email')}
              />
              <TextInput
                id="bk-phone"
                name="phone"
                type="tel"
                label="Mobile (optional)"
                labelClassName={labelClass}
                autoComplete="tel"
                value={form.phone}
                onChange={update('phone')}
              />
            </div>
          </fieldset>

          <Checkbox isSelected={agreed} onChange={setAgreed} className="text-sm text-afrilink-fg-80">
            <span>
              I agree to the{' '}
              <Button variant="plain" type="button" onPress={() => onOpenLegal?.('terms')} className="text-afrilink-orange-strong font-semibold hover:underline">
                Terms &amp; Conditions
              </Button>{' '}
              and consent to my details being processed under the{' '}
              <Button variant="plain" type="button" onPress={() => onOpenLegal?.('popia')} className="text-afrilink-orange-strong font-semibold hover:underline">
                POPIA Privacy Notice
              </Button>
              .
            </span>
          </Checkbox>

          {error && (
            <Alert tone="danger">{error}</Alert>
          )}

          {/* Total + pay */}
          <div className="border-t border-afrilink-grey-light pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-afrilink-fg-60">Total</div>
              <div className="text-2xl font-bold text-afrilink-fg">{formatZAR(total)}</div>
            </div>
            <CTAButton type="submit" variant="orange" size="lg" disabled={submitting || !selected} icon={!submitting}>
              {submitting ? (
                <span className="inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Redirecting to PayFast…
                </span>
              ) : (
                'Pay securely with PayFast'
              )}
            </CTAButton>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-afrilink-fg-60">
            <Lock className="w-3.5 h-3.5" />
            You'll complete payment on PayFast's secure page. Afrilink never sees your card details.
          </p>
        </form>
    </Dialog>
  );
}
