import {
  costsComplete,
  isOverdue,
  nextPaymentAction,
  orderAmounts,
  outstanding,
  reconcile,
  type Currency,
  type Payment,
  type Role,
  type Snapshot,
} from './domain.js';
export type DeskBucket = 'attention' | 'waiting' | 'upcoming' | 'done';
export interface DeskItem {
  paymentId: string;
  orderId: string;
  reference: string;
  company: string;
  orderReference: string;
  description: string;
  direction: Payment['direction'];
  currency: Currency;
  outstandingMinor: number;
  dueDate: string;
  bucket: DeskBucket;
  reason: string;
  actionLabel: string;
  action: 'payment' | 'reconcile' | 'review' | 'view';
  priority: number;
}
export interface OrderCase {
  id: string;
  reference: string;
  description: string;
  client: string;
  supplier: string;
  country: string;
  stage: string;
  incoming: ReturnType<typeof orderAmounts>;
  outgoing: ReturnType<typeof orderAmounts>;
  clientCurrency: Currency;
  supplierCurrency: Currency;
  attentionCount: number;
  waitingCount: number;
  paymentCount: number;
}
export interface DeskProjection {
  builtAt: string;
  items: DeskItem[];
  orders: OrderCase[];
  counts: Record<DeskBucket, number>;
}
export function buildDesk(data: Snapshot, role: Role, now = new Date()): DeskProjection {
  const today = now.toISOString().slice(0, 10);
  const soon = new Date(+now + 7 * 86400000).toISOString().slice(0, 10);
  const items: DeskItem[] = data.payments
    .map((p) => {
      const order = data.orders.find((o) => o.id === p.orderId);
      const party = data.parties.find((x) => x.id === p.partyId);
      const check = reconcile(p);
      const next = nextPaymentAction(p, role);
      let bucket: DeskBucket = 'waiting';
      let reason = 'Waiting for finance';
      let action: DeskItem['action'] = 'view';
      let actionLabel = next.label;
      let priority = 8;
      if (p.status === 'cancelled') {
        bucket = 'done';
        reason = 'Record closed';
        actionLabel = 'View history';
        priority = 12;
      } else if (
        p.status === 'available' &&
        !check.hasDiscrepancy &&
        !check.feeReviewRequired &&
        costsComplete(p) &&
        check.predicted !== null
      ) {
        bucket = 'done';
        reason = 'Funds usable · amounts checked';
        actionLabel = 'View record';
        priority = 11;
      } else if (p.status === 'awaiting_approval') {
        bucket = role === 'finance' ? 'waiting' : 'attention';
        reason = role === 'finance' ? 'With an approver' : 'Ready for your approval';
        action = role === 'finance' ? 'view' : 'payment';
        priority = 0;
      } else if (role === 'approver') {
        reason = p.outcomeUncertain ? 'Finance is checking the result' : 'With finance';
        actionLabel = 'View record';
      } else if (p.outcomeUncertain || p.status === 'failed') {
        bucket = 'attention';
        reason = p.outcomeUncertain
          ? 'The transfer result needs checking'
          : 'A failed transfer needs review';
        action = 'review';
        priority = 1;
      } else if (check.hasDiscrepancy || check.feeReviewRequired) {
        bucket = 'attention';
        reason = check.feeReviewRequired
          ? 'Confirm who agreed to pay the fees'
          : 'An amount needs checking';
        action = 'reconcile';
        actionLabel = 'Check the difference';
        priority = 2;
      } else if (['initiated', 'processing'].includes(p.status)) {
        bucket = isOverdue(p, today) ? 'attention' : 'waiting';
        reason = isOverdue(p, today) ? 'Receipt is overdue' : 'Waiting for receipt';
        action = 'payment';
        actionLabel = 'Record recipient confirmation';
        priority = 3;
      } else if (p.status === 'received') {
        bucket = 'attention';
        reason = 'Received. Confirm when it is usable.';
        action = 'payment';
        priority = 4;
      } else if (p.status === 'available') {
        bucket = 'attention';
        reason = 'Finish recording the costs';
        action = 'reconcile';
        actionLabel = 'Record costs';
        priority = 7;
      } else if (p.status === 'draft') {
        bucket = 'attention';
        reason = 'A draft is ready to prepare';
        action = 'payment';
        priority = 6;
      } else {
        bucket = p.dueDate <= soon ? 'attention' : 'upcoming';
        reason = isOverdue(p, today)
          ? 'Payment is overdue'
          : p.dueDate <= soon
            ? 'Approved · due soon'
            : 'Approved · planned ahead';
        action = 'payment';
        priority = 5;
      }
      return {
        paymentId: p.id,
        orderId: p.orderId,
        reference: p.reference,
        company: party?.name || 'Unknown company',
        orderReference: order?.reference || '',
        description: order?.description || '',
        direction: p.direction,
        currency: p.currency,
        outstandingMinor: outstanding(p),
        dueDate: p.dueDate,
        bucket,
        reason,
        actionLabel,
        action,
        priority,
      };
    })
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        a.dueDate.localeCompare(b.dueDate) ||
        a.reference.localeCompare(b.reference),
    );
  return {
    builtAt: now.toISOString(),
    items,
    counts: Object.fromEntries(
      ['attention', 'waiting', 'upcoming', 'done'].map((bucket) => [
        bucket,
        items.filter((i) => i.bucket === bucket).length,
      ]),
    ) as Record<DeskBucket, number>,
    orders: data.orders.map((o) => {
      const linked = items.filter((i) => i.orderId === o.id);
      const supplier = data.parties.find((p) => p.id === o.supplierId);
      return {
        id: o.id,
        reference: o.reference,
        description: o.description,
        client: data.parties.find((p) => p.id === o.clientId)?.name || '',
        supplier: supplier?.name || '',
        country: supplier?.country || '',
        stage: o.stage,
        incoming: orderAmounts(o, data.payments, 'incoming'),
        outgoing: orderAmounts(o, data.payments, 'outgoing'),
        clientCurrency: o.clientCurrency,
        supplierCurrency: o.supplierCurrency,
        attentionCount: linked.filter((i) => i.bucket === 'attention').length,
        waitingCount: linked.filter((i) => i.bucket === 'waiting').length,
        paymentCount: linked.length,
      };
    }),
  };
}
