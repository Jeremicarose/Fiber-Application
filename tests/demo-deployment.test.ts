import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { openDatabase } from '../server/database.js';
import { createApp } from '../server/app.js';
import { ensureDemoSetup } from '../server/demo.js';

test('the public-demo login selects demo records without bypassing employee authentication', async () => {
  const db = openDatabase(':memory:');
  const origin = 'https://demo.example.com';
  const app = createApp(db, { origin, secure: true, production: true, defaultDataset: 'demo' });
  try {
    await request(app).get('/api/snapshot?dataset=demo').expect(401);
    await request(app)
      .post('/api/auth/setup')
      .set('Origin', origin)
      .send({
        name: 'Isolated deployment test',
        email: 'deployment@example.com',
        password: 'isolated-deployment-test-only',
      })
      .expect(201);
    const login = await request(app)
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({
        email: 'deployment@example.com',
        password: 'isolated-deployment-test-only',
      })
      .expect(200);
    assert.equal(login.body.dataset, 'demo');
    assert.equal(login.body.user.role, 'admin');
    assert.match(login.headers['set-cookie'][0], /HttpOnly/);
    assert.match(login.headers['set-cookie'][0], /Secure/);
    assert.match(login.headers['set-cookie'][0], /SameSite=Strict/);
  } finally {
    db.close();
  }
});

test('DEMO_MODE fails closed when required judge passwords are missing or too short', async () => {
  const db = openDatabase(':memory:');
  try {
    await assert.rejects(() => ensureDemoSetup(db, { DEMO_MODE: 'true' }), /DEMO_FINANCE_PASSWORD/);
    await assert.rejects(
      () =>
        ensureDemoSetup(db, {
          DEMO_MODE: 'true',
          DEMO_FINANCE_PASSWORD: 'short',
          DEMO_APPROVER_PASSWORD: 'valid-approver-password',
        }),
      /DEMO_FINANCE_PASSWORD/,
    );
  } finally {
    db.close();
  }
});

test('DEMO_MODE seeds idempotently and enforces server-side execution and dataset blocks', async () => {
  const db = openDatabase(':memory:');
  const origin = 'https://judge-demo.example.com';
  const env = {
    DEMO_MODE: 'true',
    DEMO_FINANCE_EMAIL: 'finance@akeenah.example',
    DEMO_FINANCE_PASSWORD: 'test-finance-password-123',
    DEMO_APPROVER_EMAIL: 'approver@akeenah.example',
    DEMO_APPROVER_PASSWORD: 'test-approver-password-456',
    KEYWAY_APP_ID: 'keyway_should_be_ignored',
  };
  try {
    const first = await ensureDemoSetup(db, env);
    assert.equal(first.createdUsers, 3);
    assert.equal(first.seededDemo, true);
    assert.equal(first.createdComparison, true);

    const second = await ensureDemoSetup(db, env);
    assert.equal(second.createdUsers, 0);
    assert.equal(second.seededDemo, false);
    assert.equal(second.createdComparison, false);

    assert.equal(Number(db.prepare('SELECT count(*) n FROM users').get()!.n), 3);
    assert.equal(
      Number(db.prepare("SELECT count(*) n FROM parties WHERE dataset='demo'").get()!.n),
      6,
    );
    assert.equal(
      Number(db.prepare("SELECT count(*) n FROM parties WHERE dataset='live'").get()!.n),
      0,
    );

    const app = createApp(db, {
      origin,
      secure: true,
      production: true,
      demoMode: true,
      trustProxy: true,
    });

    await request(app).get('/api/health').expect(200, { ok: true });
    await request(app).get('/api/auth/setup').expect(200, { needsSetup: false, demoMode: true });
    await request(app)
      .post('/api/auth/setup')
      .set('Origin', origin)
      .send({
        name: 'Blocked admin',
        email: 'blocked@example.com',
        password: 'blocked-password-1234',
      })
      .expect(403);

    const wallet = await request(app).get('/api/wallet/config').expect(200);
    assert.equal(wallet.body.appId, null);

    const financeAgent = request.agent(app);
    const financeLogin = await financeAgent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({
        email: env.DEMO_FINANCE_EMAIL,
        password: env.DEMO_FINANCE_PASSWORD,
      })
      .expect(200);
    assert.equal(financeLogin.body.dataset, 'demo');
    assert.equal(financeLogin.body.user.role, 'finance');
    assert.match(financeLogin.headers['set-cookie'][0], /HttpOnly/);
    assert.match(financeLogin.headers['set-cookie'][0], /Secure/);
    assert.match(financeLogin.headers['set-cookie'][0], /SameSite=Strict/);

    const financeCookie = financeLogin.headers['set-cookie'][0].split(';')[0];

    const me = await request(app).get('/api/auth/me').set('Cookie', financeCookie).expect(200);
    assert.equal(me.body.demoMode, true);
    assert.equal(me.body.defaultDataset, 'demo');

    const providersRes = await request(app)
      .get('/api/providers')
      .set('Cookie', financeCookie)
      .expect(200);
    for (const p of providersRes.body) {
      assert.equal(p.execute, false);
      assert.equal(p.trackNetworkStatus, false);
    }

    const demoDesk = await request(app)
      .get('/api/desk?dataset=demo')
      .set('Cookie', financeCookie)
      .expect(200);
    assert.equal(demoDesk.body.orders.length, 6);
    assert.equal(demoDesk.body.payments.length, 12);

    await request(app).get('/api/desk?dataset=live').set('Cookie', financeCookie).expect(403);
    await request(app).get('/api/snapshot?dataset=live').set('Cookie', financeCookie).expect(403);
    await request(app)
      .post('/api/parties')
      .set('Origin', origin)
      .set('Cookie', financeCookie)
      .send({ dataset: 'live', kind: 'supplier', name: 'Blocked live' })
      .expect(403);

    const samplePayment = demoDesk.body.payments[0];
    await request(app)
      .post('/api/providers/fiber_testnet/execute')
      .set('Origin', origin)
      .set('Cookie', financeCookie)
      .send({})
      .expect(403);
    await request(app)
      .post(`/api/payments/${samplePayment.id}/fiber/execute`)
      .set('Origin', origin)
      .set('Cookie', financeCookie)
      .send({ version: samplePayment.version })
      .expect(403);
    await request(app)
      .post(`/api/payments/${samplePayment.id}/fiber/refresh`)
      .set('Origin', origin)
      .set('Cookie', financeCookie)
      .send({ version: samplePayment.version })
      .expect(403);
    await request(app)
      .post('/api/demo/supplier-comparison/verify-testnet')
      .set('Origin', origin)
      .set('Cookie', financeCookie)
      .send({ paymentHash: '0x' + '0'.repeat(64) })
      .expect(403);

    // Ensure a payment cannot falsely become "paid" or "received" without evidence.
    await request(app)
      .post(`/api/payments/${samplePayment.id}/transition`)
      .set('Origin', origin)
      .set('Cookie', financeCookie)
      .send({ version: samplePayment.version, status: 'paid' })
      .expect(400);
    await request(app)
      .post(`/api/payments/${samplePayment.id}/transition`)
      .set('Origin', origin)
      .set('Cookie', financeCookie)
      .send({ version: samplePayment.version, status: 'received' })
      .expect(400);

    const approverAgent = request.agent(app);
    const approverLogin = await approverAgent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({
        email: env.DEMO_APPROVER_EMAIL,
        password: env.DEMO_APPROVER_PASSWORD,
      })
      .expect(200);
    assert.equal(approverLogin.body.dataset, 'demo');
    assert.equal(approverLogin.body.user.role, 'approver');
  } finally {
    db.close();
  }
});
