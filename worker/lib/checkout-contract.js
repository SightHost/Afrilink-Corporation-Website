// @ts-check
// Guest checkout contract (E02 story 1): request schemas and the error-code
// map, shared by routes/checkout.js and the demo checkout (worker/demo/app.js),
// so both answer the same shapes without the demo importing a systemClient
// module (AD-3).

import { z } from 'zod';
import { UUID_RE } from './http.js';

export const HOLD_EXPIRED_MESSAGE = 'Your seats were released after 30 minutes. Choose your tickets again.';

/** Codes raised by create_checkout_order / submit_checkout_details → [status, user-facing text]. */
export const CHECKOUT_ERRORS = {
  TICKET_TYPE_NOT_FOUND: [404, 'That ticket type no longer exists.'],
  ORDER_NOT_FOUND: [404, "We couldn't find that order. Choose your tickets again."],
  EVENT_NOT_AVAILABLE: [409, 'This event is not available for booking.'],
  SALES_CLOSED: [409, 'Ticket sales for this ticket type have closed.'],
  SALES_NOT_OPEN: [409, 'Ticket sales for this ticket type have not opened yet.'],
  SOLD_OUT: [409, 'Those seats have just gone. Choose again.'],
  HOLD_EXPIRED: [409, HOLD_EXPIRED_MESSAGE],
  ORDER_NOT_PENDING: [409, 'This order can no longer be paid. Choose your tickets again.'],
  ORDER_LIMIT: [400, 'That is more tickets than one order allows. Choose fewer tickets.'],
  INVALID_LINES: [400, 'Choose a ticket type and how many tickets you want.'],
  MIXED_EVENTS: [400, 'All tickets in one order must be for the same event.'],
  INVALID_CHECKOUT_DETAILS: [400, 'Check the details: every delegate needs a first name, a last name and a valid email address, and a phone number may hold only digits, spaces and + ( ) -.'],
  DELEGATE_COUNT: [400, 'Name one delegate for each ticket.'],
  BILLING_ADDRESS_REQUIRED: [400, 'Orders above R 5 000,00 need a billing address for the tax invoice. Add your billing address.'],
  INVALID_BILLING_DETAILS: [400, 'Check the billing details: the address needs a street line, a city and a postal code, and a VAT number has 10 digits starting with 4.'],
};

const name = z.string().max(200);
const email = z.string().max(320);

export const HoldBody = z
  .object({
    lines: z
      .array(
        z
          .object({
            ticketTypeId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
            quantity: z.number().int().min(1).max(1000),
          })
          .strict()
      )
      .min(1)
      .max(10),
    turnstileToken: z.string().max(2048),
    replacesOrderId: z.string().regex(UUID_RE).nullish(),
  })
  .strict();

export const PayBody = z
  .object({
    buyer: z
      .object({
        firstName: name,
        lastName: name,
        email,
        phone: z.string().max(60).nullish(),
        // For the tax invoice (E02-REQ-40, 41): the address is required above R5,000 (checked in SQL)
        billingAddress: z
          .object({ line1: z.string().max(200), line2: z.string().max(200).nullish(), city: z.string().max(200), postalCode: z.string().max(40) })
          .strict()
          .nullish(),
        vatNumber: z.string().max(40).nullish(),
      })
      .strict(),
    delegates: z
      .array(z.object({ ticketTypeId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), firstName: name, lastName: name, email }).strict())
      .min(1)
      .max(1000),
    consent: z.object({ given: z.boolean(), wordingVersion: z.string().max(60) }).strict(),
  })
  .strict();

