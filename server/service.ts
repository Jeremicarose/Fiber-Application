import { randomUUID } from 'node:crypto';
import {
  TRANSITIONS,
  toMinor,
  convert,
  transactionCharges,
  type Currency,
  type Order,
  type Party,
  type Payment,
  type User,
} from '../shared/domain.js';
import {
  AppError,
  audit,
  getRecord,
  insert,
  stages,
  transaction,
  update,
  type DB,
} from './database.js';
import {
  orderSchema,
  partySchema,
  paymentSchema,
  reconciliationSchema,
  transitionSchema,
} from './validation.js';

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AppError(400, message);
}
function minor(value: string, currency: Currency) {
  try {
    return toMinor(value, currency);
  } catch (e) {
    throw new AppError(400, (e as Error).message);
  }
}
export function saveParty(db: DB, input: unknown, user: User, id?: string) {
  const { version, ...data } = partySchema.parse(input);
  return transaction(db, () => {
    const existing = id ? getRecord<Party>(db, 'parties', id) : null;
    if (existing)
      check(
        existing.kind === data.kind && existing.dataset === data.dataset,
        'Party type and record source cannot be changed.',
      );
    const digitalChanged =
      !existing ||
      existing.acceptsDigital !== data.acceptsDigital ||
      existing.canUseDigital !== data.canUseDigital ||
      existing.verificationNote !== data.verificationNote;
    const fields = {
      ...data,
      verifiedAt: data.acceptsDigital
        ? digitalChanged
          ? new Date().toISOString()
          : existing!.verifiedAt
        : null,
      verifiedBy: data.acceptsDigital ? (digitalChanged ? user.id : existing!.verifiedBy) : null,
    };
    const entityId = id || randomUUID();
    if (id) {
      check(version, 'Record version is required.');
      update(db, 'parties', id, version, fields);
    } else
      insert(db, 'parties', {
        id: entityId,
        ...fields,
        version: 1,
        createdAt: new Date().toISOString(),
      });
    audit(
      db,
      entityId,
      user.name,
      id ? 'Contact updated' : 'Contact registered',
      `${data.name}; digital acceptance: ${data.acceptsDigital ? 'verified by employee' : 'unverified'}. ${data.verificationNote}`,
      data.dataset,
    );
    return getRecord<Party>(db, 'parties', entityId);
  });
}
export function saveOrder(db: DB, input: unknown, user: User, id?: string) {
  const { version, clientQuote, supplierQuote, ...data } = orderSchema.parse(input);
  return transaction(db, () => {
    const client = getRecord<Party>(db, 'parties', data.clientId);
    const supplier = getRecord<Party>(db, 'parties', data.supplierId);
    check(
      client.kind === 'client' && supplier.kind === 'supplier',
      'Select a client and a supplier.',
    );
    check(
      client.dataset === data.dataset && supplier.dataset === data.dataset,
      'Demo and live records cannot be linked.',
    );
    check(
      supplier.currencies.includes(data.supplierCurrency),
      'The supplier does not support this quotation currency. Update the supplier after confirming acceptance.',
    );
    check(stages(db).includes(data.stage), 'Select a configured order stage.');
    const fields = {
      ...data,
      clientQuoteMinor: minor(clientQuote, data.clientCurrency),
      supplierQuoteMinor: minor(supplierQuote, data.supplierCurrency),
    };
    const entityId = id || randomUUID();
    if (id) {
      const old = getRecord<Order>(db, 'orders', id);
      check(old.dataset === data.dataset, 'Record source cannot change.');
      const linked = db.prepare('SELECT count(*) n FROM payments WHERE orderId = ?').get(id)!
        .n as number;
      check(
        !linked ||
          (old.clientId === data.clientId &&
            old.supplierId === data.supplierId &&
            old.clientCurrency === data.clientCurrency &&
            old.supplierCurrency === data.supplierCurrency),
        'Linked payments lock the client, supplier and quotation currencies.',
      );
      check(version, 'Record version is required.');
      update(db, 'orders', id, version, fields);
    } else
      insert(db, 'orders', {
        id: entityId,
        ...fields,
        version: 1,
        createdAt: new Date().toISOString(),
      });
    audit(
      db,
      entityId,
      user.name,
      id ? 'Order updated' : 'Order created',
      `${data.reference}: ${data.stage}`,
      data.dataset,
    );
    return getRecord<Order>(db, 'orders', entityId);
  });
}
export function createPayment(db: DB, input: unknown, user: User) {
  const { expected, ...data } = paymentSchema.parse(input);
  return transaction(db, () => {
    const order = getRecord<Order>(db, 'orders', data.orderId);
    check(order.dataset === data.dataset, 'Demo and live records cannot be linked.');
    const partyId = data.direction === 'incoming' ? order.clientId : order.supplierId;
    const counterparty = getRecord<Party>(db, 'parties', partyId);
    check(
      data.currency ===
        (data.direction === 'incoming' ? order.clientCurrency : order.supplierCurrency),
      'Payment currency must match the corresponding order quotation.',
    );
    check(
      data.direction === 'incoming' || counterparty.methods.includes(data.method),
      'The supplier has not recorded acceptance of this payment method.',
    );
    check(
      data.currency !== data.settlementCurrency || Number(data.fxRate) === 1,
      'Same-currency payments must use an FX rate of 1.',
    );
    const expectedMinor = minor(expected, data.currency);
    check(expectedMinor > 0, 'Expected amount must be greater than zero.');
    convert(expectedMinor, data.currency, data.settlementCurrency, data.fxRate);
    const now = new Date().toISOString();
    const p: Payment = {
      id: randomUUID(),
      ...data,
      partyId,
      expectedMinor,
      status: 'draft',
      initiatedMinor: null,
      receivedMinor: null,
      usableMinor: null,
      bankFeeMinor: 0,
      intermediaryFeeMinor: 0,
      fxCostMinor: 0,
      otherFeeMinor: 0,
      deductedFeeMinor: 0,
      approvedAt: null,
      initiatedAt: null,
      receivedAt: null,
      usableAt: null,
      transactionRef: '',
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    insert(db, 'payments', p);
    audit(db, p.id, user.name, 'Payment recorded', p.reference, p.dataset, p.requestedAt);
    return p;
  });
}
export function transitionPayment(db: DB, id: string, input: unknown, user: User) {
  const data = transitionSchema.parse(input);
  return transaction(db, () => {
    const p = getRecord<Payment>(db, 'payments', id);
    check(
      TRANSITIONS[p.status].includes(data.status),
      `Cannot move from ${p.status} to ${data.status}.`,
    );
    if (data.status === 'approved' && !['admin', 'approver'].includes(user.role))
      throw new AppError(403, 'An approver or administrator must approve this payment.');
    if (user.role === 'approver' && !['approved', 'draft'].includes(data.status))
      throw new AppError(403, 'Finance staff must record payment activity.');
    const latest = db.prepare('SELECT max(occurredAt) time FROM events WHERE entityId = ?').get(id)!
      .time as string | null;
    check(
      Date.parse(data.occurredAt) >= Date.parse(latest || p.requestedAt),
      'This event must occur after the previous recorded payment event.',
    );
    const fields: Partial<Payment> = { status: data.status, updatedAt: new Date().toISOString() };
    const step = {
      approved: 'approvedAt',
      initiated: 'initiatedAt',
      received: 'receivedAt',
      available: 'usableAt',
    } as const;
    if (data.status in step) fields[step[data.status as keyof typeof step]] = data.occurredAt;
    if (['initiated', 'received', 'available'].includes(data.status)) {
      check(
        data.transactionRef || p.transactionRef,
        'Record a bank/provider reference or receipt reference for this event.',
      );
      check(data.amount !== undefined, 'Record the observed amount for this event.');
      const currency = data.status === 'initiated' ? p.currency : p.settlementCurrency;
      const actual = minor(data.amount, currency);
      check(
        actual > 0,
        'An initiation, receipt or availability confirmation needs a positive observed amount.',
      );
      check(
        data.status !== 'available' || (p.receivedMinor !== null && actual <= p.receivedMinor),
        'Usable funds cannot exceed recorded received funds.',
      );
      if (data.status === 'initiated') {
        check(actual >= p.deductedFeeMinor, 'Deducted charges exceed the initiated amount.');
        fields.initiatedMinor = actual;
      }
      if (data.status === 'received') fields.receivedMinor = actual;
      if (data.status === 'available') fields.usableMinor = actual;
      fields.transactionRef = data.transactionRef || p.transactionRef;
    }
    check(data.status !== 'failed' || data.note.trim().length >= 5, 'Explain the payment failure.');
    update(db, 'payments', id, data.version, fields);
    audit(
      db,
      id,
      user.name,
      `Status: ${data.status}`,
      JSON.stringify({ from: p.status, ...data }),
      p.dataset,
      data.occurredAt,
    );
    return getRecord<Payment>(db, 'payments', id);
  });
}
export function reconcilePayment(db: DB, id: string, input: unknown, user: User) {
  const data = reconciliationSchema.parse(input);
  return transaction(db, () => {
    const p = getRecord<Payment>(db, 'payments', id);
    check(p.status !== 'cancelled', 'Cancelled payment records cannot be changed.');
    const fields = {
      bankFeeMinor: minor(data.bankFee, p.currency),
      intermediaryFeeMinor: minor(data.intermediaryFee, p.currency),
      fxCostMinor: minor(data.fxCost, p.currency),
      otherFeeMinor: minor(data.otherFee, p.currency),
      deductedFeeMinor: minor(data.deductedFee, p.currency),
      initiatedMinor: data.initiated === null ? null : minor(data.initiated, p.currency),
      receivedMinor: data.received === null ? null : minor(data.received, p.settlementCurrency),
      usableMinor: data.usable === null ? null : minor(data.usable, p.settlementCurrency),
      fxRate: data.fxRate,
      updatedAt: new Date().toISOString(),
    };
    check(
      (fields.initiatedMinor !== null) === (p.initiatedAt !== null),
      'Use the initiation workflow to record when funds were sent.',
    );
    check(
      (fields.receivedMinor !== null) === (p.receivedAt !== null),
      'Use the receipt workflow to record when funds arrived.',
    );
    check(
      (fields.usableMinor !== null) === (p.usableAt !== null),
      'Use the availability workflow to record when funds became usable.',
    );
    check(
      [fields.initiatedMinor, fields.receivedMinor, fields.usableMinor].every(
        (v) => v === null || v > 0,
      ),
      'Confirmed observed amounts must be positive. A missing receipt cannot be recorded as settled.',
    );
    check(
      fields.usableMinor === null ||
        (fields.receivedMinor !== null && fields.usableMinor <= fields.receivedMinor),
      'Usable funds cannot exceed received funds.',
    );
    check(
      fields.deductedFeeMinor <= transactionCharges({ ...p, ...fields }),
      'Deducted charges cannot exceed bank, intermediary and other charges combined.',
    );
    check(
      fields.deductedFeeMinor <= (fields.initiatedMinor ?? p.expectedMinor),
      'Deducted charges cannot exceed the transfer amount.',
    );
    check(
      p.currency !== p.settlementCurrency || Number(data.fxRate) === 1,
      'Same-currency payments must use an FX rate of 1.',
    );
    convert(
      fields.initiatedMinor ?? p.expectedMinor,
      p.currency,
      p.settlementCurrency,
      data.fxRate,
    );
    update(db, 'payments', id, data.version, fields);
    audit(
      db,
      id,
      user.name,
      'Reconciliation updated',
      JSON.stringify({ reason: data.reason, before: p, changes: fields }),
      p.dataset,
      p.usableAt || p.receivedAt || p.initiatedAt || p.requestedAt,
    );
    return getRecord<Payment>(db, 'payments', id);
  });
}
