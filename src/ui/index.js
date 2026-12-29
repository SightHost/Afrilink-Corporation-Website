// @ts-check
/**
 * src/ui — the one shared component library (AD-21, INV-13).
 *
 * Pages, views, components and apps import buttons, form fields, modals,
 * card shells and date fields only from this file. `npm run guards`
 * (scripts/check-ui-guard.mjs) fails when a file outside src/ui renders a raw
 * <button>, <input>, <select> or <textarea>.
 *
 * Variant notes:
 * - Button `variant="plain"` and Card `variant="plain"` carry no colours and
 *   exist only so marketing compositions (navbar toggles, carousel arrows,
 *   filter pills) keep their one-off look while gaining press handling and a
 *   focus ring. New portal code uses the semantic variants.
 * - Glass button variants are for marketing heroes over photography only.
 */
export { Button, buttonVariants, buttonVariantSurfaces, buttonSizes, focusRing, focusRingInverse } from './primitives/Button.jsx';
export { Card, CardHeader, CardBody, CardFooter, CardMedia, cardVariants } from './primitives/Card.jsx';
export { FormField, FieldParts, TextInput, Textarea, Select, Checkbox, RadioGroup, Radio, inputClass } from './primitives/Field.jsx';
export { Dialog, DialogTitle } from './primitives/Dialog.jsx';
export { Drawer } from './primitives/Drawer.jsx';
export { Table, TableHeader, Column, TableBody, Row, Cell } from './primitives/Table.jsx';
export { Badge, badgeTones } from './primitives/Badge.jsx';
export { StatusPill, STATUS_PILL_STATES } from './primitives/StatusPill.jsx';
export { Money } from './primitives/Money.jsx';
export { NumberField } from './primitives/NumberField.jsx';
export { Stepper } from './patterns/Stepper.jsx';
export { Alert, alertTones } from './primitives/Alert.jsx';
export { Spinner } from './primitives/Spinner.jsx';
export { EmptyState } from './primitives/EmptyState.jsx';
export { DateField, DatePicker, DateTimePicker } from './dates/DateControls.jsx';
export { QrCode, ticketQrValue, QR_VALUE_RE } from './domain/QrCode.jsx';
export { TicketPass } from './domain/TicketPass.jsx';
export { HoldTimer, HOLD_WARNING_TEXT, HOLD_EXPIRED_TEXT } from './domain/HoldTimer.jsx';
export { OrderSummary } from './domain/OrderSummary.jsx';
export { TicketTypeOption } from './domain/TicketTypeOption.jsx';
export { DelegateFields } from './domain/DelegateFields.jsx';
export { ConsentField, CONSENT_WORDING, CONSENT_WORDING_VERSION } from './domain/ConsentField.jsx';
export { PayFastButton } from './domain/PayFastButton.jsx';
export { DocumentLink, formatFileSize } from './domain/DocumentLink.jsx';
export { Sidebar } from './shells/Sidebar.jsx';
export { PortalShell } from './shells/PortalShell.jsx';
export { cn } from './lib/cn.js';
export { SAST, SAST_LABEL, isoToCalendarDate, calendarDateToIso, isoToZoned, zonedToIso, formatSastDate, formatSastTime, formatSastDateTime } from './lib/dates.js';
export { formatCents, vatFromGross } from './lib/money.js';
// Client-side navigation for every Button/Link href (portal apps wire it to wouter)
export { RouterProvider } from 'react-aria-components';
export { postHiddenForm } from './lib/forms.js';
