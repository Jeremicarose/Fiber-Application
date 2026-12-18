import type { DeskProjection } from './desk.js';
export const CURRENCIES = ['KES', 'USD', 'EUR', 'GBP', 'CNY', 'JPY', 'SUSD'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const METHODS = [
  'bank_transfer',
  'swift',
  'mobile_money',
  'cash',
  'other',
  'fiber_testnet',
] as const;
export type Method = (typeof METHODS)[number];
export const STATUSES = [
  'draft',
  'awaiting_approval',
  'approved',
  'initiated',
  'processing',
  'received',
  'available',
  'failed',
  'cancelled',
] as const;
export type Status = (typeof STATUSES)[number];
export type Role = 'admin' | 'finance' | 'approver';
export type Dataset = 'live' | 'demo';
export const FEE_RESPONSIBILITIES = ['unconfirmed', 'sender', 'recipient', 'shared'] as const;
export type FeeResponsibility = (typeof FEE_RESPONSIBILITIES)[number];
export const FEE_LABELS: Record<FeeResponsibility, string> = {
  unconfirmed: 'Fee agreement unconfirmed',
  sender: 'Sender pays deducted fees',
  recipient: 'Recipient pays deducted fees',
  shared: 'Deducted fees shared by agreement',
};
export const LABELS: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  swift: 'SWIFT',
  mobile_money: 'Mobile money',
  cash: 'Cash',
  other: 'Other',
  fiber_testnet: 'Fiber testnet (SUSD)',
  SUSD: 'SUSD (test asset)',
  draft: 'Draft',
  awaiting_approval: 'Awaiting approval',
  approved: 'Approved',
  initiated: 'Initiated',
  processing: 'Processing',
  received: 'Received',
  available: 'Available',
  failed: 'Failed',
  cancelled: 'Cancelled',
  incoming: 'Incoming',
  outgoing: 'Outgoing',
  admin: 'Administrator',
  finance: 'Finance',
  approver: 'Approver',
};
export const DEFAULT_STAGES = [
  'Client enquiry',
  'RFQ received',
  'Supplier quotation requested',
  'Supplier quotation received',
  'Akeenah quotation prepared',
  'Client quotation sent',
  'Order confirmed',
  'Payment coordination',
  'Fulfilment',
];
export const TRANSITIONS: Record<Status, Status[]> = {
  draft: ['awaiting_approval', 'cancelled'],
  awaiting_approval: ['approved', 'draft', 'cancelled'],
  approved: ['initiated', 'cancelled'],
  initiated: ['processing', 'received', 'failed'],
  processing: ['received', 'failed'],
  received: ['available'],
  available: [],
  failed: ['cancelled'],
  cancelled: [],
};
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}
export interface Party {
  id: string;
  kind: 'client' | 'supplier';
  name: string;
  contactName: string;
  email: string;
  phone: string;
  country: string;
  // Legacy company records can require an explicit currency correction.
  currency: Currency | null;
  currencies: Currency[];
  methods: Method[];
  acceptsDigital: boolean;
  canUseDigital: boolean;
  verificationNote: string;
  verifiedAt: string | null;
  verifiedBy: string | null;
  dataset: Dataset;
  version: number;
  createdAt: string;
}
export interface Order {
  clientQuoteKnown: boolean;
  supplierQuoteKnown: boolean;
  id: string;
  reference: string;
  description: string;
  clientId: string;
  supplierId: string;
  clientCurrency: Currency;
  supplierCurrency: Currency;
  clientQuoteMinor: number;
  supplierQuoteMinor: number;
  expectedDate: string;
  stage: string;
  notes: string;
  dataset: Dataset;
  version: number;
  createdAt: string;
}
export const COST_FIELDS = [
  'bankFeeMinor',
  'intermediaryFeeMinor',
  'fxCostMinor',
  'otherFeeMinor',
] as const;
export type CostField = (typeof COST_FIELDS)[number];
export type FeeField = CostField | 'deductedFeeMinor';
export const FEE_FIELDS = [...COST_FIELDS, 'deductedFeeMinor'] as const;
export type FiberExecutionState = 'none' | 'pending' | 'uncertain' | 'succeeded' | 'failed';
export interface Payment {
  knownFees: FeeField[];
  obligationConfirmedAt: string | null;
  outcomeUncertain: boolean;
  failureVerified: boolean;
  reviewNote: string;
  replacesPaymentId: string | null;
  id: string;
  reference: string;
  orderId: string;
  partyId: string;
  direction: 'incoming' | 'outgoing';
  currency: Currency;
  settlementCurrency: Currency;
  method: Method;
  status: Status;
  expectedMinor: number;
  initiatedMinor: number | null;
  receivedMinor: number | null;
  usableMinor: number | null;
  bankFeeMinor: number;
  intermediaryFeeMinor: number;
  fxCostMinor: number;
  otherFeeMinor: number;
  deductedFeeMinor: number;
  feeResponsibility: FeeResponsibility;
  recipientFeeMinor: number;
  feeAgreementNote: string;
  fxRate: string;
  dueDate: string;
  requestedAt: string;
  approvedAt: string | null;
  initiatedAt: string | null;
  receivedAt: string | null;
  usableAt: string | null;
  transactionRef: string;
  notes: string;
  dataset: Dataset;
  version: number;
  createdAt: string;
  updatedAt: string;
  fiberPaymentHash: string | null;
  fiberAsset: string | null;
  fiberNetwork: string | null;
  fiberAmountUnits: string | null;
  fiberSenderStatus: string | null;
  fiberRecipientStatus: string | null;
  fiberFeeUnits: string | null;
  fiberSenderNodeId: string | null;
  fiberRecipientNodeId: string | null;
  fiberCheckedAt: string | null;
  fiberLastError: string | null;
  fiberExecutionState: FiberExecutionState;
}
export interface AuditEvent {
  id: string;
  entityId: string;
  actor: string;
  action: string;
  detail: string;
  occurredAt: string;
  recordedAt: string;
}
export interface Snapshot {
  desk?: DeskProjection;
  dataset: Dataset;
  parties: Party[];
  orders: Order[];
  payments: Payment[];
  events: AuditEvent[];
  stages: string[];
}
export const digits = (currency: Currency) => (currency === 'JPY' ? 0 : 2);
export function toMinor(value: string, currency: Currency): number {
  const places = digits(currency);
  if (
    !new RegExp(`^\\d{1,12}(?:\\.\\d{1,${places || 1}})?$`).test(value) ||
    (places === 0 && value.includes('.'))
  )
    throw new Error(`Use a non-negative ${currency} amount with at most ${places} decimal places.`);
  const [whole, fraction = ''] = value.split('.');
  const result = Number(
    BigInt(whole) * 10n ** BigInt(places) + BigInt(fraction.padEnd(places, '0') || '0'),
  );
  if (!Number.isSafeInteger(result) || result > 1_000_000_000_000)
    throw new Error('Amount is too large.');
  return result;
}
export function amountInput(value: number | null, currency: Currency): string {
  return value === null ? '' : (value / 10 ** digits(currency)).toFixed(digits(currency));
}
export function money(value: number, currency: Currency): string {
  if (currency === 'SUSD')
    return `SUSD (test) ${new Intl.NumberFormat('en-KE', { minimumFractionDigits: digits(currency), maximumFractionDigits: digits(currency) }).format(value / 10 ** digits(currency))}`;
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
    minimumFractionDigits: digits(currency),
  }).format(value / 10 ** digits(currency));
}
export function convert(amount: number, from: Currency, to: Currency, rate: string): number {
  if (!/^\d{1,8}(?:\.\d{1,8})?$/.test(rate) || Number(rate) <= 0)
    throw new Error('Enter a positive FX rate with at most eight decimals.');
  const [whole, fraction = ''] = rate.split('.');
  const numerator = BigInt(whole + fraction) * BigInt(amount) * 10n ** BigInt(digits(to));
  const denominator = 10n ** BigInt(fraction.length + digits(from));
  const result = Number((numerator + denominator / 2n) / denominator);
  if (!Number.isSafeInteger(result)) throw new Error('Converted amount is too large.');
  return result;
}
export function reconcile(p: Payment) {
  const predicted =
    p.initiatedMinor === null || !feeKnown(p, 'deductedFeeMinor')
      ? null
      : convert(p.initiatedMinor - p.deductedFeeMinor, p.currency, p.settlementCurrency, p.fxRate);
  const differences = {
    predicted,
    initiatedDifference: p.initiatedMinor === null ? null : p.initiatedMinor - p.expectedMinor,
    receivedDifference:
      predicted === null || p.receivedMinor === null ? null : p.receivedMinor - predicted,
    usableDifference:
      p.receivedMinor === null || p.usableMinor === null ? null : p.usableMinor - p.receivedMinor,
  };
  const outstandingMinor = outstanding(p);
  return {
    ...differences,
    outstandingMinor,
    feeCredit: creditedDeductedFees(p),
    feeReviewRequired: needsFeeReview(p),
    costsIncomplete: !costsComplete(p) || !feeKnown(p, 'deductedFeeMinor'),
    hasDiscrepancy:
      [
        differences.initiatedDifference,
        differences.receivedDifference,
        differences.usableDifference,
      ].some((v) => v !== null && v !== 0) ||
      (['received', 'available'].includes(p.status) && outstandingMinor > 0),
  };
}
export const feeKnown = (p: Payment, field: FeeField) =>
  p.knownFees?.includes(field) ?? p[field] > 0;
export const feeObservation = (p: Payment, field: FeeField): number | null =>
  feeKnown(p, field) ? p[field] : null;
export const costsComplete = (p: Payment) => COST_FIELDS.every((field) => feeKnown(p, field));
export const transactionCharges = (p: Payment) =>
  p.bankFeeMinor + p.intermediaryFeeMinor + p.otherFeeMinor;
export const totalCost = (p: Payment) => transactionCharges(p) + p.fxCostMinor;
export function needsFeeReview(p: Payment): boolean {
  return (
    p.status !== 'cancelled' &&
    p.deductedFeeMinor > 0 &&
    (!p.feeResponsibility ||
      p.feeResponsibility === 'unconfirmed' ||
      (p.feeAgreementNote?.trim().length ?? 0) < 10)
  );
}
export function creditedDeductedFees(p: Payment): number {
  // A bank deduction is not evidence that the recipient agreed to accept less.
  if (needsFeeReview(p) || !feeKnown(p, 'deductedFeeMinor')) return 0;
  if (p.feeResponsibility === 'recipient') return p.deductedFeeMinor;
  if (p.feeResponsibility === 'shared')
    return Math.min(p.deductedFeeMinor, Math.max(0, p.recipientFeeMinor || 0));
  return 0;
}
export function outstanding(p: Payment): number {
  if (p.status === 'cancelled') return 0;
  // Confirmed receipt discharges an obligation; availability is tracked separately.
  if (p.receivedMinor === null || !['received', 'available'].includes(p.status))
    return p.expectedMinor;
  const [whole, fraction = ''] = p.fxRate.split('.');
  const numerator = BigInt(p.receivedMinor) * 10n ** BigInt(fraction.length + digits(p.currency));
  const denominator = BigInt(whole + fraction) * 10n ** BigInt(digits(p.settlementCurrency));
  const receivedSource = Number((numerator + denominator / 2n) / denominator);
  return Math.max(0, p.expectedMinor - receivedSource - creditedDeductedFees(p));
}
export const isOverdue = (p: Payment, today = new Date().toISOString().slice(0, 10)) =>
  p.dueDate < today && outstanding(p) > 0;
export function hoursBetween(start: string | null, end: string | null): number | null {
  return start && end ? (Date.parse(end) - Date.parse(start)) / 3_600_000 : null;
}
export function average(values: (number | null)[]): { value: number | null; samples: number } {
  const known = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return {
    value: known.length ? known.reduce((a, b) => a + b, 0) / known.length : null,
    samples: known.length,
  };
}
export function summarize(payments: Payment[]) {
  const active = payments.filter((p) => p.status !== 'cancelled');
  return {
    currencies: CURRENCIES.filter((currency) => payments.some((p) => p.currency === currency)).map(
      (currency) => {
        const rows = payments.filter((p) => p.currency === currency);
        return {
          currency,
          incoming: rows
            .filter((p) => p.direction === 'incoming')
            .reduce((s, p) => s + outstanding(p), 0),
          outgoing: rows
            .filter((p) => p.direction === 'outgoing')
            .reduce((s, p) => s + outstanding(p), 0),
          bank: rows.some((p) => feeKnown(p, 'bankFeeMinor'))
            ? rows.reduce((s, p) => s + (feeObservation(p, 'bankFeeMinor') || 0), 0)
            : null,
          intermediary: rows.some((p) => feeKnown(p, 'intermediaryFeeMinor'))
            ? rows.reduce((s, p) => s + (feeObservation(p, 'intermediaryFeeMinor') || 0), 0)
            : null,
          fx: rows.some((p) => feeKnown(p, 'fxCostMinor'))
            ? rows.reduce((s, p) => s + (feeObservation(p, 'fxCostMinor') || 0), 0)
            : null,
          other: rows.some((p) => feeKnown(p, 'otherFeeMinor'))
            ? rows.reduce((s, p) => s + (feeObservation(p, 'otherFeeMinor') || 0), 0)
            : null,
          charges: rows.some(
            (p) =>
              feeKnown(p, 'bankFeeMinor') ||
              feeKnown(p, 'intermediaryFeeMinor') ||
              feeKnown(p, 'otherFeeMinor'),
          )
            ? rows.reduce((s, p) => s + transactionCharges(p), 0)
            : null,
          count: rows.length,
          completeCosts: rows.filter(costsComplete).length,
          unknownCosts: rows.filter((p) => !costsComplete(p)).length,
          averageCost: rows.some(costsComplete)
            ? Math.round(
                rows.filter(costsComplete).reduce((s, p) => s + totalCost(p), 0) /
                  rows.filter(costsComplete).length,
              )
            : null,
        };
      },
    ),
    completed: active.filter((p) => p.status === 'available').length,
    pending: active.filter((p) => !['available', 'failed'].includes(p.status)).length,
    failed: active.filter((p) => p.status === 'failed').length,
    overdue: active.filter((p) => isOverdue(p)).length,
    approval: average(active.map((p) => hoursBetween(p.requestedAt, p.approvedAt))),
    initiation: average(active.map((p) => hoursBetween(p.approvedAt, p.initiatedAt))),
    settlement: average(active.map((p) => hoursBetween(p.initiatedAt, p.receivedAt))),
    availability: average(active.map((p) => hoursBetween(p.initiatedAt, p.usableAt))),
    distribution: STATUSES.map((status) => ({
      status,
      count: payments.filter((p) => p.status === status).length,
    })),
  };
}

export const ACTION_LABELS: Record<Status, string> = {
  draft: 'Return for changes',
  awaiting_approval: 'Request approval',
  approved: 'Approve payment',
  initiated: 'Record bank payment',
  processing: 'Record still processing',
  received: 'Confirm amount received',
  available: 'Confirm funds usable',
  failed: 'Record confirmed failure',
  cancelled: 'Cancel this record',
};
export function allowedActions(p: Payment, role: Role): Status[] {
  if (p.outcomeUncertain) return [];
  return TRANSITIONS[p.status].filter(
    (s) =>
      role === 'admin' ||
      (role === 'approver' ? ['approved', 'draft'].includes(s) : s !== 'approved'),
  );
}
export function nextPaymentAction(p: Payment, role: Role) {
  if (p.status === 'cancelled')
    return { label: 'View history', detail: 'This record is closed.', status: null };
  if (role === 'approver' && p.status !== 'awaiting_approval')
    return {
      label: 'Waiting for finance',
      detail:
        'Finance staff record transfers, receipt and any amount checks. You can review the linked order and history.',
      status: null,
    };
  if (p.outcomeUncertain)
    return {
      label: role === 'approver' ? 'View payment needing a check' : 'Check with the bank',
      detail: 'The external result is uncertain. Do not pay again until it is checked.',
      status: null,
    };
  if (p.status === 'failed')
    return {
      label: role === 'approver' ? 'View failed payment' : 'Review failed payment',
      detail: 'Check the original transfer before preparing another attempt.',
      status: null,
    };
  if (p.status === 'awaiting_approval' && role === 'finance')
    return {
      label: 'Waiting for an approver',
      detail: 'An approver or administrator must review this payment.',
      status: null,
    };
  const choices = allowedActions(p, role);
  const preferred = choices.includes('received') ? 'received' : choices[0];
  if (preferred)
    return {
      label: ACTION_LABELS[preferred],
      detail:
        preferred === 'approved'
          ? 'Review the amount, payee and supporting information.'
          : preferred === 'initiated'
            ? 'Record a transfer already made through your bank or provider.'
            : preferred === 'received'
              ? 'Confirm what the recipient actually received.'
              : preferred === 'available'
                ? 'Receipt does not yet confirm usable funds.'
                : 'Send this recorded obligation to an approver.',
      status: preferred,
    };
  if (p.status === 'awaiting_approval')
    return {
      label: 'Waiting for an approver',
      detail: 'An approver or administrator must review this payment.',
      status: null,
    };
  const r = reconcile(p);
  return {
    label:
      r.hasDiscrepancy || r.feeReviewRequired
        ? 'Check amount differences'
        : r.costsIncomplete
          ? 'Record missing costs'
          : 'View payment',
    detail: 'Review recorded amounts and evidence on this page.',
    status: null,
  };
}
export function workItems(payments: Payment[], role: Role, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(+now + 7 * 86400000).toISOString().slice(0, 10);
  return payments
    .flatMap((p) => {
      if (p.status === 'cancelled' || (p.status === 'awaiting_approval' && role === 'finance'))
        return [];
      const r = reconcile(p);
      let reason = '';
      let priority = 9;
      if (p.status === 'awaiting_approval' && role !== 'finance') {
        reason = 'Waiting for your approval';
        priority = 0;
      } else if (role === 'approver') return [];
      else if (p.outcomeUncertain) {
        reason = 'External result needs checking';
        priority = 1;
      } else if (p.status === 'failed') {
        reason = 'Failed payment needs review';
        priority = 1;
      } else if (r.hasDiscrepancy || r.feeReviewRequired) {
        reason = 'Amount or fee agreement needs checking';
        priority = 2;
      } else if (['initiated', 'processing'].includes(p.status)) {
        reason = 'Receipt confirmation missing';
        priority = 3;
      } else if (isOverdue(p, today)) {
        reason = 'Payment overdue';
        priority = 4;
      } else if (p.status === 'received') {
        reason = 'Usable funds not yet confirmed';
        priority = 5;
      } else if (p.dueDate <= soon && outstanding(p) > 0 && p.status !== 'awaiting_approval') {
        reason = 'Due within seven days';
        priority = 6;
      } else if (p.status === 'available' && r.costsIncomplete) {
        reason = 'Costs still need recording';
        priority = 8;
      } else if (p.status === 'draft') {
        reason = 'Draft ready to prepare';
        priority = 7;
      }
      return reason
        ? [
            {
              paymentId: p.id,
              reason,
              priority,
              dueDate: p.dueDate,
              ...nextPaymentAction(p, role),
              ...(priority === 2
                ? { label: 'Check amount differences', status: null }
                : priority === 8
                  ? { label: 'Record missing costs', status: null }
                  : {}),
            },
          ]
        : [];
    })
    .sort((a, b) => a.priority - b.priority || a.dueDate.localeCompare(b.dueDate));
}
export function orderAmounts(order: Order, payments: Payment[], direction: Payment['direction']) {
  const rows = payments.filter(
    (p) => p.orderId === order.id && p.direction === direction && p.status !== 'cancelled',
  );
  const quote = direction === 'incoming' ? order.clientQuoteMinor : order.supplierQuoteMinor;
  const known = direction === 'incoming' ? order.clientQuoteKnown : order.supplierQuoteKnown;
  const allocated = rows.reduce((s, p) => s + p.expectedMinor, 0);
  return {
    quoted: known ? quote : null,
    allocated,
    outstanding: rows.reduce((s, p) => s + outstanding(p), 0),
    unallocated: known ? Math.max(0, quote - allocated) : null,
  };
}
