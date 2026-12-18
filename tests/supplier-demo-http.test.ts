import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Duplex } from 'node:stream';
import type { Socket } from 'node:net';
import type { Express, Request, Response } from 'express';
import { createApp } from '../server/app.js';
import { insert, openDatabase, snapshot } from '../server/database.js';

// Exercise the real Express middleware and JSON parser without binding a TCP port.
// This does not replace a browser or an actual network integration test.
function dispatch(
  app: Express,
  method: string,
  path: string,
  body?: unknown,
  token = '',
  origin = 'http://localhost:3000',
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const stream = new Duplex({
      read() {},
      write(chunk, _encoding, next) {
        chunks.push(Buffer.from(chunk));
        next();
      },
    });
    const req = new IncomingMessage(stream as Socket);
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
    req.method = method;
    req.url = path;
    req.headers = {
      host: 'localhost:3000',
      origin,
      ...(token ? { cookie: `af_session=${token}` } : {}),
      ...(payload
        ? { 'content-type': 'application/json', 'content-length': String(payload.length) }
        : {}),
    };
    const res = new ServerResponse(req);
    res.assignSocket(stream as Socket);
    const timeout = setTimeout(() => {
      stream.destroy();
      reject(new Error(`In-process HTTP response timed out: ${method} ${path}`));
    }, 5000);
    res.once('finish', () => {
      clearTimeout(timeout);
      try {
        resolve({
          status: res.statusCode,
          body: JSON.parse(
            Buffer.concat(chunks).toString().split('\r\n\r\n').slice(1).join('\r\n\r\n'),
          ),
        });
      } catch (error) {
        reject(error);
      } finally {
        stream.destroy();
      }
    });
    app(req as Request, res as Response);
    if (payload) req.push(payload);
    // A real HTTP parser marks the message complete before emitting end.
    // Otherwise IncomingMessage destroys its socket before async error handling finishes.
    req.complete = true;
    req.push(null);
  });
}
test('supplier demo HTTP endpoints require authentication, origin and finance permissions', async () => {
  const db = openDatabase(':memory:');
  try {
    const app = createApp(db, { origin: 'http://localhost:3000', secure: false });
    for (const role of ['admin', 'approver', 'finance'] as const) {
      insert(db, 'users', {
        id: role,
        name: `Test ${role}`,
        email: `${role}@example.com`,
        role,
        passwordHash: 'not-used-for-login',
      });
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(
        createHash('sha256').update(`test-${role}`).digest('hex'),
        role,
        Date.now() + 60000,
      );
    }
    const path = '/api/demo/supplier-comparison';
    assert.equal((await dispatch(app, 'GET', path)).status, 401);
    assert.equal(
      (await dispatch(app, 'POST', path, {}, 'test-admin', 'https://foreign.example')).status,
      403,
    );
    assert.equal((await dispatch(app, 'POST', path, {}, 'test-approver')).status, 403);
    const created = await dispatch(app, 'POST', path, {}, 'test-finance');
    assert.equal(created.status, 200);
    const repeated = await dispatch(app, 'POST', path, {}, 'test-finance');
    assert.deepEqual(created.body, repeated.body);
    assert.equal((await dispatch(app, 'GET', path, undefined, 'test-approver')).status, 200);
    assert.equal((await dispatch(app, 'PUT', path, {}, 'test-approver')).status, 403);
    assert.equal(
      (
        await dispatch(
          app,
          'POST',
          `${path}/verify-testnet`,
          { paymentHash: 'invalid' },
          'test-finance',
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await dispatch(
          app,
          'POST',
          `${path}/verify-testnet`,
          { paymentHash: '0x' + 'a'.repeat(64) },
          'test-approver',
        )
      ).status,
      403,
    );
    assert.equal(snapshot(db, 'live').payments.length, 0);
    assert.equal(snapshot(db, 'live').events.length, 0);
  } finally {
    db.close();
  }
});
