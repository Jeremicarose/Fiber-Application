import { randomUUID } from 'node:crypto';
import {
  TRANSITIONS,
  FEE_FIELDS,
  orderAmounts,
  amountInput,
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
  assertVersion,
  snapshot,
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
  reviewSchema,
  replacementSchema,
} from './validation.js';

function check(condition: unknown, message: string, field?: string): asserts condition {
  if (!condition) throw new AppError(400, message, field ? { [field]: message } : {});
}
function minor(value: string, currency: Currency, field?: string) {
  try {
    return toMinor(value, currency);
  } catch (e) {
    throw new AppError(400, (e as Error).message, field ? { [field]: (e as Error).message } : {});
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
    if (existing) assertVersion(existing, version || 0);
    if (!id) {
      const duplicate = db
        .prepare(
          'SELECT id FROM parties WHERE dataset=? AND kind=? AND lower(trim(name))=lower(trim(?)) AND lower(trim(country))=lower(trim(?))',
        )
        .get(data.dataset, data.kind, data.name, data.country);
      check(
        !duplicate,
        'This company and country are already recorded. Select the existing contact.',
        'name',
      );
    }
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
  const { version, clientQuote, supplierQuote, newClient, newSupplier, ...inputData } =
    orderSchema.parse(input);
  const data = {
    ...inputData,
    reference: inputData.reference || suggestedReference(db, 'orders', inputData.dataset),
    clientId: inputData.clientId || '',
    supplierId: inputData.supplierId || '',
  };
  return transaction(db, () => {
    if (id) {
      const old = getRecord<Order>(db, 'orders', id);
      assertVersion(old, version || 0);
    }
    check(!(data.clientId && newClient), 'Select an existing client or add a new one.', 'clientId');
    check(
      !(data.supplierId && newSupplier),
      'Select an existing supplier or add a new one.',
      'supplierId',
    );
    const inlineParty = (kind: 'client' | 'supplier', details: unknown) => {
      try {
        return saveParty(db, details, user).id;
      } catch (error) {
        if (error instanceof AppError) {
          const prefix = kind === 'client' ? 'newClient' : 'newSupplier';
          throw new AppError(
            error.status,
            error.message,
            Object.fromEntries(
              Object.entries(error.fields).map(([field, message]) => [
                `${prefix}.${field}`,
                message,
              ]),
            ),
          );
        }
        throw error;
      }
    };
    if (newClient)
      data.clientId = inlineParty('client', {
        ...newClient,
        kind: 'client',
        currencies: [newClient.currency],
        methods: ['bank_transfer'],
        dataset: data.dataset,
      });
    if (newSupplier) {
      const { method, ...details } = newSupplier;
      data.supplierId = inlineParty('supplier', {
        ...details,
        kind: 'supplier',
        currencies: [newSupplier.currency],
        methods: [method],
        dataset: data.dataset,
      });
    }
    check(data.clientId, 'Select a client or add one here.', 'clientId');
    check(data.supplierId, 'Select a supplier or add one here.', 'supplierId');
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
      supplier.currency !== null,
      'This supplier’s preferred currency needs review. Edit the supplier and confirm its preferred and supported currencies before creating an order.',
      'supplierId',
    );
    check(
      supplier.currencies.includes(data.supplierCurrency),
      `The supplier does not support ${data.supplierCurrency}. Supported currencies: ${supplier.currencies.join(', ') || 'none confirmed'}. Choose a supported currency, or edit the supplier after confirming acceptance.`,
      'supplierCurrency',
    );
    check(stages(db).includes(data.stage), 'Select a configured order stage.', 'stage');
    const fields = {
      ...data,
      clientQuoteMinor:
        clientQuote === null ? 0 : minor(clientQuote, data.clientCurrency, 'clientQuote'),
      clientQuoteKnown: clientQuote !== null,
      supplierQuoteMinor:
        supplierQuote === null ? 0 : minor(supplierQuote, data.supplierCurrency, 'supplierQuote'),
      supplierQuoteKnown: supplierQuote !== null,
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
  const {
    expected,
    confirmObligation: _confirmation,
    submitForApproval,
    confirmAdditional,
    orderVersion,
    ...inputData
  } = paymentSchema.parse(input);
  const data = {
    ...inputData,
    reference: inputData.reference || suggestedReference(db, 'payments', inputData.dataset),
  };
  return transaction(db, () => {
    const order = getRecord<Order>(db, 'orders', data.orderId);
    check(order.dataset === data.dataset, 'Demo and live records cannot be linked.');
    if (orderVersion !== undefined) assertVersion(order, orderVersion);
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

    if (data.method === 'fiber_testnet') {
      check(
        data.direction === 'outgoing',
        'Fiber testnet execution is only available for outgoing supplier payments.',
        'method',
      );
      check(
        data.currency === 'SUSD' && data.settlementCurrency === 'SUSD',
        'Fiber testnet execution currently supports only SUSD test-asset payments (no USD conversion).',
        'currency',
      );
      check(
        counterparty.acceptsDigital && counterparty.canUseDigital,
        'The supplier must have verified digital-asset acceptance before Fiber testnet execution.',
        'method',
      );
    }
    check(
      data.currency !== data.settlementCurrency || Number(data.fxRate) === 1,
      'Same-currency payments must use an FX rate of 1.',
      'fxRate',
    );
    const expectedMinor = minor(expected, data.currency, 'expected');
    check(expectedMinor > 0, 'Enter an amount greater than zero.', 'expected');
    const possibleDuplicate = db
      .prepare(
        "SELECT reference FROM payments WHERE orderId=? AND direction=? AND expectedMinor=? AND dueDate=? AND status!='cancelled'",
      )
      .get(order.id, data.direction, expectedMinor, data.dueDate);
    check(
      !possibleDuplicate || confirmAdditional,
      `A payment with this amount and due date is already recorded${possibleDuplicate ? ` as ${possibleDuplicate.reference}` : ''}. Open it or explicitly confirm this is a separate obligation.`,
      'confirmAdditional',
    );
    convert(expectedMinor, data.currency, data.settlementCurrency, data.fxRate);
    const now = new Date().toISOString();
    const p: Payment = {
      id: randomUUID(),
      ...data,
      partyId,
      expectedMinor,
      status: submitForApproval ? 'awaiting_approval' : 'draft',
      knownFees: [],
      obligationConfirmedAt: now,
      outcomeUncertain: false,
      failureVerified: false,
      reviewNote: '',
      replacesPaymentId: null,
      initiatedMinor: null,
      receivedMinor: null,
      usableMinor: null,
      bankFeeMinor: 0,
      intermediaryFeeMinor: 0,
      fxCostMinor: 0,
      otherFeeMinor: 0,
      deductedFeeMinor: 0,
      feeResponsibility: 'unconfirmed',
      recipientFeeMinor: 0,
      feeAgreementNote: '',
      approvedAt: null,
      initiatedAt: null,
      receivedAt: null,
      usableAt: null,
      transactionRef: '',
      version: 1,
      createdAt: now,
      updatedAt: now,
      fiberPaymentHash: null,
      fiberAsset: null,
      fiberNetwork: null,
      fiberAmountUnits: null,
      fiberSenderStatus: null,
      fiberRecipientStatus: null,
      fiberFeeUnits: null,
      fiberSenderNodeId: null,
      fiberRecipientNodeId: null,
      fiberCheckedAt: null,
      fiberLastError: null,
      fiberExecutionState: 'none',
    };
    insert(db, 'payments', p);
    audit(
      db,
      p.id,
      user.name,
      'Payment recorded',
      `${p.reference}. Employee confirmed the amount is owed.`,
      p.dataset,
      p.requestedAt,
    );
    if (submitForApproval)
      audit(
        db,
        p.id,
        user.name,
        'Status: awaiting_approval',
        'Prepared and submitted for approval.',
        p.dataset,
        p.requestedAt,
      );
    return p;
  });
}
export function transitionPayment(db: DB, id: string, input: unknown, user: User) {
  const parsed = transitionSchema.parse(input);
  const data = { ...parsed, occurredAt: parsed.occurredAt || new Date().toISOString() };
  return transaction(db, () => {
    const p = getRecord<Payment>(db, 'payments', id);
    assertVersion(p, data.version);
    check(
      !p.outcomeUncertain,
      'Check the uncertain external result before recording another payment action.',
    );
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
      'occurredAt',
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
        'transactionRef',
      );
      check(data.amount !== undefined, 'Record the observed amount for this event.', 'amount');
      const currency = data.status === 'initiated' ? p.currency : p.settlementCurrency;
      const actual = minor(data.amount, currency, 'amount');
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
    check(
      data.status !== 'failed' || data.note.trim().length >= 5,
      'Explain the payment failure.',
      'note',
    );
    if (data.status === 'failed') {
      fields.failureVerified = true;
      fields.reviewNote = data.note;
    }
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
    assertVersion(p, data.version);
    check(p.status !== 'cancelled', 'Cancelled payment records cannot be changed.');
    check(
      data.feeResponsibility === 'unconfirmed' || data.feeAgreementNote.length >= 10,
      'Record the agreed fee terms, their source and date (at least 10 characters).',
      'feeAgreementNote',
    );
    const split = minor(data.recipientFee, p.currency);
    const deducted =
      data.deductedFee === null ? 0 : minor(data.deductedFee, p.currency, 'deductedFee');
    check(
      data.feeResponsibility === 'shared' || split === 0,
      'Enter a recipient share only when deducted fees are shared.',
    );
    check(
      data.feeResponsibility !== 'shared' ||
        (deducted === 0 ? split === 0 : split > 0 && split < deducted),
      'For shared fees, the recipient share must be greater than zero and less than the deducted fees. Use sender or recipient for a full allocation.',
      'recipientFee',
    );
    const fields = {
      bankFeeMinor: data.bankFee === null ? 0 : minor(data.bankFee, p.currency, 'bankFee'),
      intermediaryFeeMinor:
        data.intermediaryFee === null
          ? 0
          : minor(data.intermediaryFee, p.currency, 'intermediaryFee'),
      fxCostMinor: data.fxCost === null ? 0 : minor(data.fxCost, p.currency, 'fxCost'),
      otherFeeMinor: data.otherFee === null ? 0 : minor(data.otherFee, p.currency, 'otherFee'),
      deductedFeeMinor:
        data.deductedFee === null ? 0 : minor(data.deductedFee, p.currency, 'deductedFee'),
      knownFees: FEE_FIELDS.filter(
        (field) => data[field.replace('Minor', '') as keyof typeof data] !== null,
      ),
      feeResponsibility: data.feeResponsibility,
      recipientFeeMinor:
        data.feeResponsibility === 'recipient'
          ? deducted
          : data.feeResponsibility === 'shared'
            ? split
            : 0,
      feeAgreementNote: data.feeAgreementNote,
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
      'Deducted charges cannot exceed the reported bank, intermediary and other charges combined. Record those charges first.',
      'deductedFee',
    );
    check(
      fields.deductedFeeMinor <= (fields.initiatedMinor ?? p.expectedMinor),
      'Deducted charges cannot exceed the transfer amount.',
    );
    check(
      p.currency !== p.settlementCurrency || Number(data.fxRate) === 1,
      'Same-currency payments must use an FX rate of 1.',
      'fxRate',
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

export function suggestedReference(
  db: DB,
  table: 'orders' | 'payments',
  dataset: Payment['dataset'],
) {
  const prefix = table === 'orders' ? 'AK' : 'PAY';
  const day = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  let n =
    (db.prepare(`SELECT count(*) n FROM ${table} WHERE dataset=?`).get(dataset)!.n as number) + 1;
  while (
    db
      .prepare(`SELECT id FROM ${table} WHERE dataset=? AND reference=?`)
      .get(dataset, `${prefix}-${day}-${String(n).padStart(3, '0')}`)
  )
    n++;
  return `${prefix}-${day}-${String(n).padStart(3, '0')}`;
}
export function paymentPreparation(
  db: DB,
  orderId: string,
  direction: Payment['direction'],
  dataset: Payment['dataset'],
) {
  const order = getRecord<Order>(db, 'orders', orderId);
  check(order.dataset === dataset, 'This order belongs to another workspace.');
  const party = getRecord<Party>(
    db,
    'parties',
    direction === 'incoming' ? order.clientId : order.supplierId,
  );
  const amounts = orderAmounts(order, snapshot(db, dataset).payments, direction);
  const currency = direction === 'incoming' ? order.clientCurrency : order.supplierCurrency;
  return {
    orderId,
    orderVersion: order.version,
    partyId: party.id,
    partyName: party.name,
    direction,
    currency,
    dueDate: order.expectedDate,
    reference: suggestedReference(db, 'payments', dataset),
    suggestedAmount:
      amounts.unallocated !== null && amounts.unallocated > 0
        ? amountInput(amounts.unallocated, currency)
        : '',
    ...amounts,
    methods:
      direction === 'outgoing'
        ? party.methods
        : ['bank_transfer', 'swift', 'mobile_money', 'cash', 'other'],
    existingPayments: snapshot(db, dataset).payments.filter(
      (p) => p.orderId === orderId && p.direction === direction,
    ),
  };
}
export function reviewPayment(db: DB, id: string, input: unknown, user: User) {
  if (user.role === 'approver')
    throw new AppError(403, 'Finance staff must check external payment results.');
  const data = reviewSchema.parse(input);
  return transaction(db, () => {
    const p = getRecord<Payment>(db, 'payments', id);
    assertVersion(p, data.version);
    check(
      ['approved', 'initiated', 'processing', 'failed'].includes(p.status),
      'Only an approved, sent or reported failed payment can need an external check.',
    );
    const fields: Partial<Payment> = { reviewNote: data.note, updatedAt: new Date().toISOString() };
    if (data.outcome === 'uncertain') {
      fields.outcomeUncertain = true;
      fields.failureVerified = false;
    } else if (data.outcome === 'not_sent') {
      fields.outcomeUncertain = false;
      fields.failureVerified = true;
      fields.status = 'failed';
    } else {
      fields.outcomeUncertain = false;
      fields.failureVerified = false;
      fields.status = p.initiatedAt ? 'processing' : 'approved';
    }
    update(db, 'payments', id, data.version, fields);
    audit(
      db,
      id,
      user.name,
      'External result checked',
      JSON.stringify({
        outcome: data.outcome,
        note: data.note,
        source: 'Employee report; not an automatic provider confirmation',
      }),
      p.dataset,
    );
    return getRecord<Payment>(db, 'payments', id);
  });
}
export function replaceFailedPayment(db: DB, id: string, input: unknown, user: User) {
  if (user.role === 'approver')
    throw new AppError(403, 'Finance staff must prepare a replacement.');
  const data = replacementSchema.parse(input);
  return transaction(db, () => {
    const p = getRecord<Payment>(db, 'payments', id);
    assertVersion(p, data.version);
    check(
      p.status === 'failed' && !p.outcomeUncertain && p.failureVerified,
      'Confirm with the provider that the original failed without payment before preparing a replacement.',
    );
    check(
      p.receivedMinor === null,
      'A payment with recorded receipt cannot be replaced. Reconcile the received amount first.',
    );
    update(db, 'payments', id, p.version, {
      status: 'cancelled',
      updatedAt: new Date().toISOString(),
    });
    audit(db, id, user.name, 'Replaced failed attempt', data.note, p.dataset);
    const replacement = createPayment(
      db,
      {
        reference: suggestedReference(db, 'payments', p.dataset),
        orderId: p.orderId,
        direction: p.direction,
        currency: p.currency,
        settlementCurrency: p.settlementCurrency,
        method: p.method,
        expected: amountInput(p.expectedMinor, p.currency),
        dueDate: p.dueDate,
        requestedAt: new Date().toISOString(),
        fxRate: p.fxRate,
        dataset: p.dataset,
        notes: `Replaces ${p.reference}. ${data.note}`,
        confirmObligation: true,
        submitForApproval: true,
      },
      user,
    );
    update(db, 'payments', replacement.id, replacement.version, { replacesPaymentId: p.id });
    audit(
      db,
      replacement.id,
      user.name,
      'Replacement prepared',
      `Original: ${p.reference}. No payment sent. A new approval is required.`,
      p.dataset,
    );
    return getRecord<Payment>(db, 'payments', replacement.id);
  });
}
