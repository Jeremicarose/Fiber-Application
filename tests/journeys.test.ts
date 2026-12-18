import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { openDatabase, snapshot } from '../server/database.js';
import {
  costsComplete,
  feeObservation,
  outstanding,
  reconcile,
  summarize,
  workItems,
  type Payment,
} from '../shared/domain.js';
const origin = 'http://localhost:3000';
const credentials = {
  name: 'Workflow Admin',
  email: 'workflow@example.com',
  password: 'workflow-test-password',
};
const orderInput = {
  description: 'Pump replacement',
  newClient: { name: 'New Client', country: 'Kenya', currency: 'USD' },
  newSupplier: {
    name: 'New Supplier',
    country: 'Germany',
    currency: 'USD',
    method: 'bank_transfer',
  },
  clientCurrency: 'USD',
  supplierCurrency: 'USD',
  clientQuote: '1500',
  supplierQuote: '1000',
  expectedDate: '2020-02-01',
  stage: 'Client enquiry',
  dataset: 'live',
};
test('complete employee journey, repeat submissions, conflicts and restart', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'akeenah-journey-'));
  const path = join(dir, 'flow.sqlite');
  let db = openDatabase(path);
  let app = createApp(db, { origin, secure: false });
  let admin = request.agent(app);
  try {
    await admin.post('/api/auth/setup').set('Origin', origin).send(credentials).expect(201);
    const create = () =>
      admin
        .post('/api/orders')
        .set('Origin', origin)
        .set('Idempotency-Key', 'new-order-intent')
        .send(orderInput);
    let order: any;
    await t.test(
      'one submission creates contacts and order atomically; concurrent repeated clicks create one record',
      async () => {
        const results = await Promise.all([create(), create(), create()]);
        results.forEach((r) => assert.equal(r.status, 201));
        order = results[0].body;
        assert.equal(new Set(results.map((r) => r.body.id)).size, 1);
        assert.equal(snapshot(db, 'live').parties.length, 2);
        assert.equal(snapshot(db, 'live').orders.length, 1);
        assert.equal(snapshot(db, 'live').payments.length, 0);
        assert.match(order.reference, /^AK-/);
        const duplicate = await admin
          .post('/api/orders')
          .set('Origin', origin)
          .send({ ...orderInput, reference: 'DUPLICATE-CONTACT' })
          .expect(400);
        assert.match(duplicate.body.fields['newClient.name'], /already recorded/);

        await admin
          .post('/api/orders')
          .set('Origin', origin)
          .send({
            ...orderInput,
            reference: 'BAD-ORDER',
            newClient: { ...orderInput.newClient, name: 'Rollback client' },
            newSupplier: { ...orderInput.newSupplier, name: 'Rollback supplier' },
            supplierCurrency: 'EUR',
          })
          .expect(400);
        assert.equal(
          snapshot(db, 'live').parties.length,
          2,
          'Failed order cannot leave orphan contacts.',
        );
      },
    );
    await admin
      .post('/api/users')
      .set('Origin', origin)
      .send({
        name: 'Finance',
        email: 'finance@flow.example',
        password: 'finance-workflow-test',
        role: 'finance',
      })
      .expect(201);
    await admin
      .post('/api/users')
      .set('Origin', origin)
      .send({
        name: 'Approver',
        email: 'approver@flow.example',
        password: 'approver-workflow-test',
        role: 'approver',
      })
      .expect(201);
    const finance = request.agent(app),
      approver = request.agent(app);
    await finance
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email: 'finance@flow.example', password: 'finance-workflow-test' })
      .expect(200);
    await approver
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email: 'approver@flow.example', password: 'approver-workflow-test' })
      .expect(200);
    const prep = (
      await finance
        .get(`/api/orders/${order.id}/preparation?direction=outgoing&dataset=live`)
        .expect(200)
    ).body;
    const paymentInput = {
      reference: prep.reference,
      orderId: order.id,
      orderVersion: prep.orderVersion,
      direction: 'outgoing',
      currency: prep.currency,
      settlementCurrency: 'USD',
      method: 'bank_transfer',
      expected: prep.suggestedAmount,
      dueDate: prep.dueDate,
      requestedAt: '2020-01-01T00:00:00.000Z',
      fxRate: '1',
      dataset: 'live',
      confirmObligation: true,
      submitForApproval: true,
    };
    let p: Payment;
    await t.test(
      'quoted terms are reused, but an obligation needs explicit confirmation; finance submits straight for review',
      async () => {
        assert.equal(prep.suggestedAmount, '1000.00');
        assert.equal(prep.partyName, 'New Supplier');
        await finance
          .post('/api/payments')
          .set('Origin', origin)
          .send({ ...paymentInput, confirmObligation: false })
          .expect(400);
        p = (
          await finance.post('/api/payments').set('Origin', origin).send(paymentInput).expect(201)
        ).body;
        assert.equal(p.status, 'awaiting_approval');
        assert.ok(p.obligationConfirmedAt);
        assert.equal(outstanding(p), 100000);
        assert.equal(workItems([p], 'approver')[0].label, 'Approve payment');
        assert.equal(workItems([p], 'finance').length, 0);
        const financeDesk = (await finance.get('/api/desk?dataset=live&role=admin').expect(200))
          .body;
        const approverDesk = (await approver.get('/api/desk?dataset=live').expect(200)).body;
        assert.equal(
          financeDesk.desk.items.find((item: { paymentId: string }) => item.paymentId === p.id)
            .bucket,
          'waiting',
        );
        assert.equal(
          approverDesk.desk.items.find((item: { paymentId: string }) => item.paymentId === p.id)
            .bucket,
          'attention',
        );
        await request(app).get('/api/desk?dataset=live').expect(401);
        await finance.get('/api/desk?dataset=not-a-workspace').expect(400);

        await finance
          .post('/api/payments')
          .set('Origin', origin)
          .send({ ...paymentInput, reference: 'DIFFERENT-REF' })
          .expect(400);
        await finance
          .post(`/api/payments/${p.id}/transition`)
          .set('Origin', origin)
          .send({ status: 'approved', confirmed: true, version: p.version })
          .expect(403);
        const action = { status: 'approved', confirmed: true, version: p.version };
        const repeats = await Promise.all([
          approver.post(`/api/payments/${p.id}/transition`).set('Origin', origin).send(action),
          approver.post(`/api/payments/${p.id}/transition`).set('Origin', origin).send(action),
        ]);
        repeats.forEach((r) => assert.equal(r.status, 200));
        p = repeats[0].body;
        assert.equal(
          snapshot(db, 'live').events.filter(
            (e) => e.entityId === p.id && e.action === 'Status: approved',
          ).length,
          1,
        );
      },
    );
    await t.test(
      'uncertain result can be recorded before initiation evidence exists without inventing a transfer',
      async () => {
        p = (
          await finance
            .post(`/api/payments/${p.id}/review`)
            .set('Origin', origin)
            .send({
              version: p.version,
              outcome: 'uncertain',
              confirmed: true,
              note: 'Bank submission result was lost; checking before any further action.',
            })
            .expect(200)
        ).body;
        assert.equal(p.outcomeUncertain, true);
        assert.equal(p.initiatedAt, null);
        assert.equal(outstanding(p), 100000);
        await finance
          .post(`/api/payments/${p.id}/transition`)
          .set('Origin', origin)
          .send({
            version: p.version,
            status: 'initiated',
            confirmed: true,
            amount: '1000',
            transactionRef: 'UNCONFIRMED',
          })
          .expect(400);
        p = (
          await finance
            .post(`/api/payments/${p.id}/review`)
            .set('Origin', origin)
            .send({
              version: p.version,
              outcome: 'still_processing',
              confirmed: true,
              note: 'Bank located the original transfer; finance will record its details.',
            })
            .expect(200)
        ).body;
        assert.equal(p.status, 'approved');
        assert.equal(p.initiatedAt, null);
        assert.equal(p.outcomeUncertain, false);
      },
    );
    await t.test(
      'initiation is not settlement; partial receipt and sender-borne fees retain the shortfall',
      async () => {
        p = (
          await finance
            .post(`/api/payments/${p.id}/transition`)
            .set('Origin', origin)
            .send({
              status: 'initiated',
              confirmed: true,
              version: p.version,
              amount: '1000',
              transactionRef: 'BANK-REF',
            })
            .expect(200)
        ).body;
        assert.equal(outstanding(p), 100000);
        assert.equal(p.receivedAt, null);
        assert.equal(feeObservation(p, 'bankFeeMinor'), null);
        assert.equal(summarize([p]).currencies[0].averageCost, null);
        assert.equal(workItems([p], 'finance')[0].reason, 'Receipt confirmation missing');
        p = (
          await finance
            .post(`/api/payments/${p.id}/transition`)
            .set('Origin', origin)
            .send({ status: 'received', confirmed: true, version: p.version, amount: '755' })
            .expect(200)
        ).body;
        assert.equal(outstanding(p), 24500);
        assert.equal(p.transactionRef, 'BANK-REF');
        p = (
          await finance
            .put(`/api/payments/${p.id}/reconciliation`)
            .set('Origin', origin)
            .send({
              version: p.version,
              bankFee: '245',
              intermediaryFee: null,
              fxCost: null,
              otherFee: null,
              deductedFee: '245',
              feeResponsibility: 'sender',
              feeAgreementNote: 'Supplier is owed 1000 net under signed terms.',
              fxRate: '1',
              initiated: '1000',
              received: '755',
              usable: null,
              reason: 'Bank statement checked.',
            })
            .expect(200)
        ).body;
        assert.equal(outstanding(p), 24500);
        assert.equal(costsComplete(p), false);
        assert.equal(reconcile(p).receivedDifference, 0);
        assert.equal(reconcile(p).hasDiscrepancy, true);
        assert.equal(feeObservation(p, 'intermediaryFeeMinor'), null);
      },
    );
    await t.test(
      'two employees receive a clear conflict and the second cannot overwrite',
      async () => {
        const update = {
          reference: order.reference,
          description: 'First employee update',
          clientId: order.clientId,
          supplierId: order.supplierId,
          clientCurrency: 'USD',
          supplierCurrency: 'USD',
          clientQuote: '1500',
          supplierQuote: '1000',
          expectedDate: '2020-02-01',
          stage: 'RFQ received',
          dataset: 'live',
          version: order.version,
        };
        await finance.put(`/api/orders/${order.id}`).set('Origin', origin).send(update).expect(200);
        const conflict = await admin
          .put(`/api/orders/${order.id}`)
          .set('Origin', origin)
          .send({ ...update, description: 'Second employee update' })
          .expect(409);
        assert.match(conflict.body.error, /Another employee/);
        assert.equal(snapshot(db, 'live').orders[0].description, 'First employee update');
      },
    );
    await t.test(
      'uncertain or failed payment stays visible; replacement needs checked failure and fresh approval',
      async () => {
        let failed = (
          await finance
            .post('/api/payments')
            .set('Origin', origin)
            .send({
              ...paymentInput,
              reference: 'FAILED-ATTEMPT',
              orderVersion: undefined,
              expected: '50',
            })
            .expect(201)
        ).body as Payment;
        for (const status of ['approved', 'initiated'])
          failed = (
            await (status === 'approved' ? approver : finance)
              .post(`/api/payments/${failed.id}/transition`)
              .set('Origin', origin)
              .send({
                status,
                confirmed: true,
                version: failed.version,
                ...(status === 'initiated'
                  ? { amount: '50', transactionRef: 'UNCERTAIN-REF' }
                  : {}),
              })
              .expect(200)
          ).body;
        failed = (
          await finance
            .post(`/api/payments/${failed.id}/review`)
            .set('Origin', origin)
            .send({
              version: failed.version,
              outcome: 'uncertain',
              confirmed: true,
              note: 'Provider result not known.',
            })
            .expect(200)
        ).body;
        assert.equal(outstanding(failed), 5000);
        assert.equal(workItems([failed], 'finance')[0].label, 'Check with the bank');
        await finance
          .post(`/api/payments/${failed.id}/replacement`)
          .set('Origin', origin)
          .send({ version: failed.version, confirmed: true, note: 'Try again' })
          .expect(400);
        failed = (
          await finance
            .post(`/api/payments/${failed.id}/review`)
            .set('Origin', origin)
            .send({
              version: failed.version,
              outcome: 'not_sent',
              confirmed: true,
              note: 'Provider confirmed failure without payment.',
            })
            .expect(200)
        ).body;
        const replacement = (
          await finance
            .post(`/api/payments/${failed.id}/replacement`)
            .set('Origin', origin)
            .send({
              version: failed.version,
              confirmed: true,
              note: 'Beneficiary details corrected after verified failure.',
            })
            .expect(200)
        ).body;
        assert.equal(replacement.status, 'awaiting_approval');
        assert.equal(replacement.initiatedAt, null);
        assert.equal(replacement.replacesPaymentId, failed.id);
        const records = snapshot(db, 'live');
        assert.equal(records.payments.find((x) => x.id === failed.id)!.status, 'cancelled');
        assert.equal(summarize(records.payments).currencies[0].outgoing, 29500);
      },
    );
    await t.test(
      'records and replay protection survive a restart; demo stays separate',
      async () => {
        await admin.post('/api/demo').set('Origin', origin).send({}).expect(200);
        assert.equal(snapshot(db, 'live').parties.length, 2);
        assert.equal(snapshot(db, 'demo').payments.length, 12);
        const demo = snapshot(db, 'demo');
        await admin
          .get(`/api/orders/${demo.orders[0].id}/preparation?dataset=live&direction=outgoing`)
          .expect(400);
        const before = snapshot(db, 'live');
        db.close();
        db = openDatabase(path);
        app = createApp(db, { origin, secure: false });
        admin = request.agent(app);
        await admin
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ email: credentials.email, password: credentials.password })
          .expect(200);
        const replay = await create().expect(201);
        assert.equal(replay.body.id, order.id);
        assert.deepEqual(snapshot(db, 'live'), before);
        assert.equal(
          feeObservation(
            snapshot(db, 'live').payments.find((x) => x.id === p.id)!,
            'otherFeeMinor',
          ),
          null,
        );
      },
    );
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
