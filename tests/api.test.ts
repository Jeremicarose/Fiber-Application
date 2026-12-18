import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { openDatabase, snapshot } from '../server/database.js';
import { outstanding } from '../shared/domain.js';

const origin = 'http://localhost:3000';
const credentials = {
  name: 'Test Administrator',
  email: 'admin@example.com',
  password: 'test-password-only-2026',
};
const partyInput = (kind: 'client' | 'supplier', dataset = 'live') => ({
  kind,
  name: kind === 'client' ? 'Test Client' : 'Test Supplier',
  country: 'Kenya',
  currency: 'USD',
  currencies: ['USD', 'KES'],
  methods: ['bank_transfer', 'swift'],
  dataset,
});
test('authenticated operations persist and enforce the full payment workflow', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'akeenah-test-'));
  const file = join(dir, 'test.sqlite');
  const db = openDatabase(file);
  const app = createApp(db, { origin, secure: false });
  const admin = request.agent(app);
  try {
    await t.test(
      'authentication and setup do not allow unauthenticated access or foreign origins',
      async () => {
        await request(app).get('/api/snapshot').expect(401);
        await request(app)
          .post('/api/auth/setup')
          .set('Origin', 'https://wrong.example')
          .send(credentials)
          .expect(403);
        const result = await admin
          .post('/api/auth/setup')
          .set('Origin', origin)
          .send(credentials)
          .expect(201);
        assert.match(result.headers['set-cookie'][0], /HttpOnly/);
        assert.match(result.headers['set-cookie'][0], /SameSite=Strict/);
        assert.equal(result.body.user.passwordHash, undefined);
        await request(app)
          .post('/api/auth/setup')
          .set('Origin', origin)
          .send(credentials)
          .expect(409);
        const me = await admin.get('/api/auth/me').expect(200);
        assert.equal(me.body.user.role, 'admin');
      },
    );
    const client = (
      await admin.post('/api/parties').set('Origin', origin).send(partyInput('client')).expect(201)
    ).body;
    const supplier = (
      await admin
        .post('/api/parties')
        .set('Origin', origin)
        .send(partyInput('supplier'))
        .expect(201)
    ).body;
    await t.test('supplier asset acceptance requires evidence and stale edits fail', async () => {
      await admin
        .post('/api/parties')
        .set('Origin', origin)
        .send({ ...partyInput('supplier'), acceptsDigital: true })
        .expect(400);
      await admin
        .put(`/api/parties/${supplier.id}`)
        .set('Origin', origin)
        .send({ ...partyInput('supplier'), name: 'Updated Supplier', version: supplier.version })
        .expect(200);
      await admin
        .put(`/api/parties/${supplier.id}`)
        .set('Origin', origin)
        .send({ ...partyInput('supplier'), version: supplier.version })
        .expect(409);
    });
    const orderInput = {
      reference: 'ORD-1',
      description: 'Equipment',
      clientId: client.id,
      supplierId: supplier.id,
      clientCurrency: 'USD',
      supplierCurrency: 'USD',
      clientQuote: '100',
      supplierQuote: '80',
      expectedDate: '2020-02-01',
      stage: 'Client enquiry',
      dataset: 'live',
    };
    const order = (
      await admin.post('/api/orders').set('Origin', origin).send(orderInput).expect(201)
    ).body;
    const input = {
      confirmObligation: true,
      reference: 'PAY-1',
      orderId: order.id,
      direction: 'outgoing',
      currency: 'USD',
      settlementCurrency: 'KES',
      method: 'bank_transfer',
      expected: '80',
      dueDate: '2020-02-01',
      requestedAt: '2020-01-01T00:00:00.000Z',
      fxRate: '130',
      dataset: 'live',
    };
    let payment = (await admin.post('/api/payments').set('Origin', origin).send(input).expect(201))
      .body;
    await t.test(
      'duplicate references, mixed datasets, mismatched quotation currencies and invented methods fail',
      async () => {
        await admin.post('/api/payments').set('Origin', origin).send(input).expect(201); // Same request replays without creating a second obligation.
        await admin
          .post('/api/payments')
          .set('Origin', origin)
          .send({ ...input, expected: '81' })
          .expect(409);
        await admin
          .post('/api/payments')
          .set('Origin', origin)
          .send({ ...input, reference: 'PAY-2', dataset: 'demo' })
          .expect(400);
        await admin
          .post('/api/payments')
          .set('Origin', origin)
          .send({ ...input, reference: 'PAY-2', currency: 'EUR' })
          .expect(400);
        await admin
          .post('/api/payments')
          .set('Origin', origin)
          .send({ ...input, reference: 'PAY-2', method: 'fiber' })
          .expect(400);
        await admin
          .post('/api/payments')
          .set('Origin', origin)
          .send({ ...input, reference: 'PAY-2', dueDate: '2026-02-31' })
          .expect(400);
      },
    );
    const event = (status: string, extra = {}) => ({
      confirmed: true,
      status,
      version: payment.version,
      occurredAt: '2020-01-02T00:00:00.000Z',
      ...extra,
    });
    await t.test('draft cannot skip approval, and finance cannot approve', async () => {
      await admin
        .post(`/api/payments/${payment.id}/transition`)
        .set('Origin', origin)
        .send(event('available', { amount: '80', transactionRef: 'REF-1' }))
        .expect(400);
      payment = (
        await admin
          .post(`/api/payments/${payment.id}/transition`)
          .set('Origin', origin)
          .send(event('awaiting_approval'))
          .expect(200)
      ).body;
      await admin
        .post('/api/users')
        .set('Origin', origin)
        .send({
          name: 'Finance User',
          email: 'finance@example.com',
          password: 'finance-password-2026',
          role: 'finance',
        })
        .expect(201);
      const finance = request.agent(app);
      await finance
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({ email: 'finance@example.com', password: 'finance-password-2026' })
        .expect(200);
      await finance
        .post(`/api/payments/${payment.id}/transition`)
        .set('Origin', origin)
        .send(event('approved'))
        .expect(403);
      await finance
        .put('/api/settings/stages')
        .set('Origin', origin)
        .send({ stages: ['New', 'Done'] })
        .expect(403);
      payment = (
        await admin
          .post(`/api/payments/${payment.id}/transition`)
          .set('Origin', origin)
          .send(event('approved'))
          .expect(200)
      ).body;
    });
    await t.test(
      'initiation needs external evidence and does not settle the obligation',
      async () => {
        await admin
          .post(`/api/payments/${payment.id}/transition`)
          .set('Origin', origin)
          .send(event('initiated', { amount: '80' }))
          .expect(400);
        await admin
          .post(`/api/payments/${payment.id}/transition`)
          .set('Origin', origin)
          .send(
            event('initiated', {
              amount: '80',
              transactionRef: 'REF-1',
              occurredAt: '2019-12-01T00:00:00.000Z',
            }),
          )
          .expect(400);
        payment = (
          await admin
            .post(`/api/payments/${payment.id}/transition`)
            .set('Origin', origin)
            .send(event('initiated', { amount: '80', transactionRef: 'REF-1' }))
            .expect(200)
        ).body;
        assert.equal(payment.status, 'initiated');
        assert.equal(payment.receivedAt, null);
        assert.equal(outstanding(payment), 8000);
      },
    );
    await t.test(
      'reconciliation cannot invent receipt and fees cannot be double counted',
      async () => {
        const values = {
          version: payment.version,
          bankFee: '2',
          intermediaryFee: '1',
          otherFee: '0',
          fxCost: '0.50',
          deductedFee: '3',
          feeResponsibility: 'unconfirmed',
          feeAgreementNote: '',
          fxRate: '130',
          initiated: '80',
          received: null,
          usable: null,
          reason: 'Bank statement reviewed',
        };
        await admin
          .put(`/api/payments/${payment.id}/reconciliation`)
          .set('Origin', origin)
          .send({ ...values, received: '10010' })
          .expect(400);
        await admin
          .put(`/api/payments/${payment.id}/reconciliation`)
          .set('Origin', origin)
          .send({ ...values, deductedFee: '4' })
          .expect(400);
        payment = (
          await admin
            .put(`/api/payments/${payment.id}/reconciliation`)
            .set('Origin', origin)
            .send(values)
            .expect(200)
        ).body;
        assert.equal(payment.deductedFeeMinor, 300);
        assert.equal(payment.fxCostMinor, 50);
      },
    );
    await t.test(
      'receipt and usable funds are distinct and partial receipt remains outstanding',
      async () => {
        await admin
          .post(`/api/payments/${payment.id}/transition`)
          .set('Origin', origin)
          .send(event('received', { amount: '0', transactionRef: 'ZERO' }))
          .expect(400);
        payment = (
          await admin
            .post(`/api/payments/${payment.id}/transition`)
            .set('Origin', origin)
            .send(
              event('received', {
                occurredAt: '2020-01-03T00:00:00.000Z',
                amount: '6500',
                transactionRef: 'RECEIPT-1',
              }),
            )
            .expect(200)
        ).body;
        assert.equal(payment.status, 'received');
        assert.equal(payment.usableAt, null);
        assert.equal(outstanding(payment), 3000);
        await admin
          .post(`/api/payments/${payment.id}/transition`)
          .set('Origin', origin)
          .send(event('available', { occurredAt: '2020-01-04T00:00:00.000Z', amount: '7000' }))
          .expect(400);
        payment = (
          await admin
            .post(`/api/payments/${payment.id}/transition`)
            .set('Origin', origin)
            .send(event('available', { occurredAt: '2020-01-04T00:00:00.000Z', amount: '6400' }))
            .expect(200)
        ).body;
        assert.equal(outstanding(payment), 3000);
        assert.equal(payment.usableMinor, 640000);
      },
    );
    await t.test(
      'demo import is explicit, isolated and idempotent; Fiber cannot execute',
      async () => {
        await admin.post('/api/demo').set('Origin', origin).send({}).expect(200);
        const second = await admin.post('/api/demo').set('Origin', origin).send({}).expect(200);
        assert.equal(second.body.imported, false);
        const demo = await admin.get('/api/snapshot?dataset=demo').expect(200);
        assert.equal(demo.body.payments.length, 12);
        const live = await admin.get('/api/snapshot?dataset=live').expect(200);
        assert.equal(live.body.payments.length, 1);
        await admin
          .post('/api/orders')
          .set('Origin', origin)
          .send({
            ...orderInput,
            reference: 'MIXED',
            supplierId: demo.body.parties.find((p: { kind: string }) => p.kind === 'supplier').id,
          })
          .expect(400);
        await admin.post('/api/providers/fiber/execute').set('Origin', origin).send({}).expect(503);
        await admin
          .post('/api/providers/manual/execute')
          .set('Origin', origin)
          .send({})
          .expect(409);
        assert.ok(
          live.body.events.filter((e: { entityId: string }) => e.entityId === payment.id).length >=
            6,
        );
      },
    );
    await t.test(
      'used order stages cannot be removed and linked parties cannot be replaced',
      async () => {
        await admin
          .put('/api/settings/stages')
          .set('Origin', origin)
          .send({ stages: ['New', 'Complete'] })
          .expect(409);
        const other = (
          await admin
            .post('/api/parties')
            .set('Origin', origin)
            .send({ ...partyInput('client'), name: 'Another client' })
            .expect(201)
        ).body;
        await admin
          .put(`/api/orders/${order.id}`)
          .set('Origin', origin)
          .send({ ...orderInput, clientId: other.id, version: order.version })
          .expect(400);
      },
    );
    await t.test('logout invalidates the server session', async () => {
      await admin.post('/api/auth/logout').set('Origin', origin).send({}).expect(200);
      await admin.get('/api/snapshot').expect(401);
    });
    db.close();
    const reopened = openDatabase(file);
    try {
      const saved = snapshot(reopened, 'live');
      assert.equal(saved.payments[0].status, 'available');
      assert.equal(saved.payments[0].receivedMinor, 650000);
      assert.ok(saved.events.length > 6);
    } finally {
      reopened.close();
    }
  } finally {
    try {
      db.close();
    } catch {
      /* Already closed after persistence test. */
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
