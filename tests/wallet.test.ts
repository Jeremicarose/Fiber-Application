import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/database.js';
import { contentSecurityPolicy, walletConfig } from '../server/wallet-config.js';
import { formatCkb } from '../shared/wallet.js';

test('wallet configuration exposes only a valid public app ID and testnet', () => {
  assert.equal(walletConfig({}).appId, null);
  assert.equal(walletConfig({ KEYWAY_APP_ID: 'not-a-keyway-id' }).appId, null);
  assert.deepEqual(
    walletConfig({
      KEYWAY_APP_ID: ' keyway_test_application ',
      FIBER_TESTNET_SENDER_TOKEN: 'not-public',
    }),
    {
      provider: 'keyway',
      appId: 'keyway_test_application',
      network: 'ckb-testnet',
    },
  );
});

test('wallet config is public but does not grant access to employee records', async () => {
  const db = openDatabase(':memory:');
  try {
    const app = createApp(db, {
      origin: 'https://flow.example.com',
      secure: true,
      production: true,
    });
    const config = await request(app).get('/api/wallet/config').expect(200);
    assert.deepEqual(Object.keys(config.body).sort(), ['appId', 'network', 'provider']);
    assert.equal(config.body.network, 'ckb-testnet');
    await request(app).get('/api/snapshot').expect(401);
  } finally {
    db.close();
  }
});

test('wallet CSP allows the pinned provider endpoints without loosening script execution', () => {
  const enabled = contentSecurityPolicy(true);
  assert.match(enabled, /connect-src 'self' https:\/\/api\.ckbkeyway\.dev/);
  assert.match(enabled, /https:\/\/testnet\.ckbapp\.dev/);
  assert.match(enabled, /script-src 'self';/);
  assert.doesNotMatch(enabled, /unsafe-eval|mainnet|\*/);
  assert.doesNotMatch(contentSecurityPolicy(false), /ckbkeyway|unsafe-inline/);
});

test('wallet balances retain CKB precision and never pretend to be USD', () => {
  assert.equal(formatCkb(0n), '0 CKB');
  assert.equal(formatCkb(1n), '0.00000001 CKB');
  assert.equal(formatCkb(100000001n), '1.00000001 CKB');
  assert.equal(formatCkb(123456789012345678901n), '1,234,567,890,123.45678901 CKB');
});
