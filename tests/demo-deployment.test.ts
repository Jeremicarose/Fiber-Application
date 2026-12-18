import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { openDatabase } from '../server/database.js';
import { createApp } from '../server/app.js';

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
