import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/database.js';

const origin = 'http://localhost:3000';
const credentials = {
  name: 'Supplier test operator',
  email: 'supplier-test@example.com',
  password: 'isolated-supplier-test-only',
};
const supplierInput = (currency: 'KES' | 'USD') => ({
  kind: 'supplier',
  name: `Persistence ${currency} Supplier`,
  country: 'Kenya',
  currency,
  currencies: [currency],
  methods: ['bank_transfer'],
  dataset: 'live',
  contactName: 'Original Contact',
  email: 'original@example.com',
  phone: '+254700000111',
});

for (const currency of ['KES', 'USD'] as const) {
  test(`${currency} supplier fields survive API creation, editing and database restart`, async () => {
    const directory = mkdtempSync(join(tmpdir(), 'akeenah-supplier-'));
    const file = join(directory, 'test.sqlite');
    let db = openDatabase(file);
    let admin = request.agent(createApp(db, { origin, secure: false }));
    try {
      await admin.post('/api/auth/setup').set('Origin', origin).send(credentials).expect(201);
      const input = supplierInput(currency);
      const created = await admin
        .post('/api/parties')
        .set('Origin', origin)
        .send(input)
        .expect(201);
      const saved = created.body;
      const assertFields = (record: Record<string, unknown>, expected = input) => {
        for (const field of [
          'name',
          'country',
          'currency',
          'currencies',
          'methods',
          'contactName',
          'email',
          'phone',
          'dataset',
        ] as const)
          assert.deepEqual(record[field], expected[field], field);
      };
      assertFields(saved);
      const row = db.prepare('SELECT * FROM parties WHERE id=?').get(saved.id)!;
      assertFields({
        ...row,
        currencies: JSON.parse(row.currencies as string),
        methods: JSON.parse(row.methods as string),
      });

      const reloaded = await admin.get('/api/snapshot?dataset=live').expect(200);
      assertFields(reloaded.body.parties.find((p: { id: string }) => p.id === saved.id));
      const unchanged = await admin
        .put(`/api/parties/${saved.id}`)
        .set('Origin', origin)
        .send({ ...input, version: saved.version })
        .expect(200);
      assertFields(unchanged.body);

      const edited = {
        ...input,
        contactName: 'Updated Contact',
        email: 'updated@example.com',
        phone: '+254700000222',
      };
      const updated = await admin
        .put(`/api/parties/${saved.id}`)
        .set('Origin', origin)
        .send({ ...edited, version: unchanged.body.version })
        .expect(200);
      assertFields(updated.body, edited);

      db.close();
      db = openDatabase(file);
      admin = request.agent(createApp(db, { origin, secure: false }));
      await admin
        .post('/api/auth/login')
        .set('Origin', origin)
        .send({ email: credentials.email, password: credentials.password })
        .expect(200);
      const restarted = await admin.get('/api/desk?dataset=live').expect(200);
      assertFields(
        restarted.body.parties.find((p: { id: string }) => p.id === saved.id),
        edited,
      );
    } finally {
      db.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });
}

test('orders use persisted supplier currencies and explain unsupported choices', async () => {
  const db = openDatabase(':memory:');
  const admin = request.agent(createApp(db, { origin, secure: false }));
  try {
    await admin.post('/api/auth/setup').set('Origin', origin).send(credentials).expect(201);
    const supplier = (
      await admin.post('/api/parties').set('Origin', origin).send(supplierInput('KES')).expect(201)
    ).body;
    const client = (
      await admin
        .post('/api/parties')
        .set('Origin', origin)
        .send({ ...supplierInput('KES'), kind: 'client', name: 'Order Test Client' })
        .expect(201)
    ).body;
    const order = {
      reference: 'KES-SUPPLIER-ORDER',
      description: 'KES supplier persistence regression',
      clientId: client.id,
      supplierId: supplier.id,
      clientCurrency: 'KES',
      supplierCurrency: 'KES',
      clientQuote: '1200',
      supplierQuote: '1000',
      stage: 'Client enquiry',
      dataset: 'live',
    };
    const saved = await admin.post('/api/orders').set('Origin', origin).send(order).expect(201);
    assert.equal(saved.body.supplierCurrency, 'KES');
    const rejected = await admin
      .post('/api/orders')
      .set('Origin', origin)
      .send({ ...order, reference: 'UNSUPPORTED-CURRENCY', supplierCurrency: 'USD' })
      .expect(400);
    assert.match(rejected.body.fields.supplierCurrency, /USD/);
    assert.match(rejected.body.fields.supplierCurrency, /KES/);
    assert.match(rejected.body.error, /confirm|accept|edit|update/i);
    assert.equal(db.prepare('SELECT count(*) n FROM orders').get()!.n, 1);
  } finally {
    db.close();
  }
});

test('a preferred/supported currency mismatch is attached to the preferred-currency field', async () => {
  const db = openDatabase(':memory:');
  const admin = request.agent(createApp(db, { origin, secure: false }));
  try {
    await admin.post('/api/auth/setup').set('Origin', origin).send(credentials).expect(201);
    const rejected = await admin
      .post('/api/parties')
      .set('Origin', origin)
      .send({ ...supplierInput('KES'), currencies: ['USD'] })
      .expect(400);
    assert.match(rejected.body.fields.currency, /supported currency/i);
    assert.equal(db.prepare('SELECT count(*) n FROM parties').get()!.n, 0);
  } finally {
    db.close();
  }
});

for (const legacy of [
  { currency: '', currencies: '[]' },
  { currency: 'UNKNOWN', currencies: 'not-json' },
  { currency: '', currencies: '["KES","obsolete"]' },
]) {
  test(`legacy currency configuration is readable without guessing USD: ${JSON.stringify(legacy)}`, async () => {
    const db = openDatabase(':memory:');
    const admin = request.agent(createApp(db, { origin, secure: false }));
    try {
      await admin.post('/api/auth/setup').set('Origin', origin).send(credentials).expect(201);
      const created = (
        await admin
          .post('/api/parties')
          .set('Origin', origin)
          .send(supplierInput('KES'))
          .expect(201)
      ).body;
      // Model historical/incomplete records only in this disposable database.
      db.prepare('UPDATE parties SET currency=?,currencies=? WHERE id=?').run(
        legacy.currency,
        legacy.currencies,
        created.id,
      );
      const snapshot = await admin.get('/api/snapshot?dataset=live').expect(200);
      const supplier = snapshot.body.parties.find((p: { id: string }) => p.id === created.id);
      assert.equal(supplier.currency, null);
      assert.deepEqual(supplier.currencies, legacy.currencies.includes('KES') ? ['KES'] : []);
      assert.equal(supplier.contactName, 'Original Contact');
      assert.equal(supplier.email, 'original@example.com');
      assert.equal(supplier.phone, '+254700000111');
      assert.equal(
        db.prepare('SELECT currency FROM parties WHERE id=?').get(created.id)!.currency,
        legacy.currency,
      );
      const client = (
        await admin
          .post('/api/parties')
          .set('Origin', origin)
          .send({ ...supplierInput('KES'), kind: 'client', name: 'Legacy Review Client' })
          .expect(201)
      ).body;
      const order = {
        description: 'Legacy supplier currency review',
        clientId: client.id,
        supplierId: created.id,
        clientCurrency: 'KES',
        supplierCurrency: 'KES',
        clientQuote: '1200',
        supplierQuote: '1000',
        stage: 'Client enquiry',
        dataset: 'live',
      };
      const blocked = await admin.post('/api/orders').set('Origin', origin).send(order).expect(400);
      assert.match(blocked.body.fields.supplierId, /currency.*review/i);
      const repaired = await admin
        .put(`/api/parties/${created.id}`)
        .set('Origin', origin)
        .send({ ...supplierInput('KES'), version: supplier.version })
        .expect(200);
      assert.equal(repaired.body.currency, 'KES');
      assert.deepEqual(repaired.body.currencies, ['KES']);
      assert.equal(repaired.body.contactName, 'Original Contact');
      await admin.post('/api/orders').set('Origin', origin).send(order).expect(201);
    } finally {
      db.close();
    }
  });
}
