import { randomUUID } from 'node:crypto';
import type { Currency, Order, Party, Payment, User } from '../shared/domain.js';
import { DEFAULT_STAGES, FEE_FIELDS } from '../shared/domain.js';
import { audit, insert, transaction, type DB } from './database.js';
export function seedDemo(db: DB, actor: User) {
  return transaction(db, () => {
    if ((db.prepare("SELECT count(*) n FROM parties WHERE dataset='demo'").get()!.n as number) > 0)
      return false;
    const at = (days: number, hour = 9) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + days);
      d.setUTCHours(hour, 0, 0, 0);
      return d.toISOString();
    };
    const date = (days: number) => at(days).slice(0, 10);
    const parties: Array<Party & { currency: Currency }> = [
      ['client', 'Rift Valley Manufacturing', 'Kenya', 'KES', 'Wanjiku Njeri'],
      ['client', 'Eastline Engineering', 'Kenya', 'USD', 'Daniel Otieno'],
      ['client', 'Lakeview Industries', 'Uganda', 'USD', 'Sarah Achieng'],
      ['supplier', 'Nordwerk Equipment', 'Germany', 'EUR', 'Lena Fischer'],
      ['supplier', 'Meridian Instruments', 'United Kingdom', 'GBP', 'James Clarke'],
      ['supplier', 'Jinhai Industrial', 'China', 'USD', 'Wei Chen'],
    ].map(([kind, name, country, currency, contactName], i) => ({
      id: randomUUID(),
      kind: kind as Party['kind'],
      name,
      country,
      currency: currency as Currency,
      contactName,
      email: `contact${i + 1}@example.com`,
      phone: '',
      currencies: [currency as Currency, ...(currency === 'USD' ? [] : ['USD' as const])],
      methods: ['bank_transfer', 'swift'],
      acceptsDigital: false,
      canUseDigital: false,
      verifiedAt: null,
      verifiedBy: null,
      verificationNote: '',
      dataset: 'demo',
      version: 1,
      createdAt: at(-35),
    }));
    parties.forEach((p) => insert(db, 'parties', p));
    const orders: Order[] = Array.from({ length: 6 }, (_, i) => ({
      id: randomUUID(),
      reference: `AK-${String(i + 1).padStart(4, '0')}`,
      description: [
        'Hydraulic press and installation',
        'Precision calibration instruments',
        'Industrial compressor units',
        'Testing equipment service',
        'Conveyor replacement parts',
        'Generator lease instalment',
      ][i],
      clientId: parties[i % 3].id,
      supplierId: parties[3 + (i % 3)].id,
      clientCurrency: parties[i % 3].currency,
      supplierCurrency: parties[3 + (i % 3)].currency,
      clientQuoteKnown: true,
      supplierQuoteKnown: true,
      clientQuoteMinor: [285000000, 2480000, 3820000, 76000000, 1560000, 1840000][i],
      supplierQuoteMinor: [1680000, 1600000, 3100000, 425000, 1020000, 1500000][i],
      expectedDate: date(i - 2),
      stage: DEFAULT_STAGES[i === 3 ? 8 : 7],
      notes: 'Fictional demonstration order.',
      dataset: 'demo',
      version: 1,
      createdAt: at(-28 + i),
    }));
    orders.forEach((o) => insert(db, 'orders', o));
    const paymentStates: Payment['status'][] = [
      'processing',
      'awaiting_approval',
      'available',
      'approved',
      'received',
      'failed',
      'available',
      'available',
      'draft',
      'initiated',
      'approved',
      'awaiting_approval',
    ];
    orders.forEach((order, i) =>
      ['incoming', 'outgoing'].forEach((direction, j) => {
        const status = paymentStates[i * 2 + j];
        const initiated = ['initiated', 'processing', 'received', 'available', 'failed'].includes(
          status,
        );
        const received = ['received', 'available'].includes(status);
        const approved = !['draft', 'awaiting_approval'].includes(status);
        const value = direction === 'incoming' ? order.clientQuoteMinor : order.supplierQuoteMinor;
        const currency = direction === 'incoming' ? order.clientCurrency : order.supplierCurrency;
        const bankFee = initiated ? (currency === 'KES' ? 180000 : 3500 + i * 1000) : 0;
        const p: Payment = {
          id: randomUUID(),
          reference: `PAY-${String(i * 2 + j + 1).padStart(4, '0')}`,
          orderId: order.id,
          partyId: direction === 'incoming' ? order.clientId : order.supplierId,
          direction: direction as Payment['direction'],
          currency,
          settlementCurrency: currency,
          method: j ? 'swift' : 'bank_transfer',
          status,
          expectedMinor: value,
          initiatedMinor: initiated ? value : null,
          receivedMinor: received ? value - (i === 1 && j === 0 ? 5000 : 0) : null,
          usableMinor: status === 'available' ? value - (i === 1 && j === 0 ? 5000 : 0) : null,
          bankFeeMinor: bankFee,
          intermediaryFeeMinor: initiated && j ? 2000 : 0,
          fxCostMinor: initiated && j ? 7500 : 0,
          otherFeeMinor: 0,
          deductedFeeMinor: 0,
          knownFees: [],
          obligationConfirmedAt: at(-12 + i),
          outcomeUncertain: status === 'failed',
          failureVerified: false,
          reviewNote: '',
          replacesPaymentId: null,
          feeResponsibility: 'unconfirmed',
          recipientFeeMinor: 0,
          feeAgreementNote: '',
          fxRate: '1',
          dueDate: date(i - 2),
          requestedAt: at(-12 + i),
          approvedAt: approved ? at(-10 + i) : null,
          initiatedAt: initiated ? at(-9 + i, 11) : null,
          receivedAt: received ? at(-7 + i, 14) : null,
          usableAt: status === 'available' ? at(-6 + i, 9) : null,
          transactionRef: initiated ? `DEMO-REF-${i + 1}-${j + 1}` : '',
          notes: 'Fictional example. No funds were sent.',
          dataset: 'demo',
          version: 1,
          createdAt: at(-12 + i),
          updatedAt: at(-1, 10 + (i % 6)),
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
        p.knownFees = FEE_FIELDS.filter((field) => p[field] > 0);
        insert(db, 'payments', p);
        audit(
          db,
          p.id,
          'Demo import',
          'Payment recorded',
          'Fictional record, not a real transfer.',
          'demo',
          p.requestedAt,
        );
        if (p.approvedAt)
          audit(
            db,
            p.id,
            'Demo import',
            'Status: approved',
            'Fictional approval.',
            'demo',
            p.approvedAt,
          );
        if (p.initiatedAt)
          audit(
            db,
            p.id,
            'Demo import',
            'Status: initiated',
            'Fictional initiation.',
            'demo',
            p.initiatedAt,
          );
        if (p.receivedAt)
          audit(
            db,
            p.id,
            'Demo import',
            'Status: received',
            'Fictional receipt.',
            'demo',
            p.receivedAt,
          );
        if (p.usableAt)
          audit(
            db,
            p.id,
            'Demo import',
            'Status: available',
            'Fictional availability.',
            'demo',
            p.usableAt,
          );
        if (['processing', 'failed'].includes(status))
          audit(
            db,
            p.id,
            'Demo import',
            `Status: ${status}`,
            status === 'failed'
              ? 'Fictional beneficiary-detail rejection.'
              : 'Fictional processing state.',
            'demo',
            at(-2),
          );
      }),
    );
    audit(
      db,
      'workspace',
      actor.name,
      'Demo imported',
      'Fictional records created in the demo dataset.',
      'demo',
    );
    return true;
  });
}
