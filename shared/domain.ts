export const CURRENCIES = ['KES', 'USD', 'EUR', 'GBP', 'CNY', 'JPY'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const METHODS = ['bank_transfer', 'swift', 'mobile_money', 'cash', 'other'] as const;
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
export const LABELS: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  swift: 'SWIFT',
  mobile_money: 'Mobile money',
  cash: 'Cash',
  other: 'Other',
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
  currency: Currency;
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
export interface Payment {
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
    p.initiatedMinor === null
      ? null
      : convert(p.initiatedMinor - p.deductedFeeMinor, p.currency, p.settlementCurrency, p.fxRate);
  return {
    predicted,
    initiatedDifference: p.initiatedMinor === null ? null : p.initiatedMinor - p.expectedMinor,
    receivedDifference:
      predicted === null || p.receivedMinor === null ? null : p.receivedMinor - predicted,
    usableDifference:
      p.receivedMinor === null || p.usableMinor === null ? null : p.usableMinor - p.receivedMinor,
  };
}
export const transactionCharges = (p: Payment) =>
  p.bankFeeMinor + p.intermediaryFeeMinor + p.otherFeeMinor;
export const totalCost = (p: Payment) => transactionCharges(p) + p.fxCostMinor;
export function outstanding(p: Payment): number {
  if (p.status === 'cancelled') return 0;
  // Confirmed receipt discharges an obligation; availability is tracked separately.
  if (p.receivedMinor === null || !['received', 'available'].includes(p.status))
    return p.expectedMinor;
  const [whole, fraction = ''] = p.fxRate.split('.');
  const numerator = BigInt(p.receivedMinor) * 10n ** BigInt(fraction.length + digits(p.currency));
  const denominator = BigInt(whole + fraction) * 10n ** BigInt(digits(p.settlementCurrency));
  const receivedSource = Number((numerator + denominator / 2n) / denominator);
  return Math.max(0, p.expectedMinor - receivedSource - p.deductedFeeMinor);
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
          bank: rows.reduce((s, p) => s + p.bankFeeMinor, 0),
          intermediary: rows.reduce((s, p) => s + p.intermediaryFeeMinor, 0),
          fx: rows.reduce((s, p) => s + p.fxCostMinor, 0),
          other: rows.reduce((s, p) => s + p.otherFeeMinor, 0),
          charges: rows.reduce((s, p) => s + transactionCharges(p), 0),
          count: rows.length,
          averageCost: rows.length
            ? Math.round(rows.reduce((s, p) => s + totalCost(p), 0) / rows.length)
            : 0,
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
