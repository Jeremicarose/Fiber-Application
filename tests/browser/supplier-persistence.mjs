// Real-browser regression. Uses only a disposable database; never creates or sends payments.
// Install agent-browser, or supply its executable through AGENT_BROWSER_BIN.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const binary = process.env.AGENT_BROWSER_BIN || 'agent-browser';
const folder = mkdtempSync(join(tmpdir(), 'akeenah-supplier-browser-'));
const database = join(folder, 'test.sqlite');
const reports = [];
let server, session;
let serverLog = '';
function cli(args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      binary,
      args,
      { timeout: 35000, maxBuffer: 2_000_000 },
      (error, stdout, stderr) => {
        if (error)
          reject(
            new Error(
              `Browser command ${args.find((a) => !a.startsWith('-'))} failed: ${stderr || stdout}`,
            ),
          );
        else resolve(stdout.trim());
      },
    );
    child.stdin.end(input);
  });
}
async function browser(...args) {
  const response = JSON.parse(await cli(['--session', session, '--json', ...args]));
  assert.equal(response.success, true, response.error);
  return response.data;
}
async function evaluate(script) {
  const response = JSON.parse(
    await cli(['--session', session, '--json', 'eval', '--stdin'], script),
  );
  assert.equal(response.success, true, response.error);
  return response.data.result;
}
async function capture() {
  await evaluate(`window.__savedRequest = null;
    if (!window.__supplierRegressionFetch) {
      window.__supplierRegressionFetch = window.fetch.bind(window);
      window.fetch = async (...args) => {
        const url = String(args[0]);
        if (/\\/fiber\\/execute|\\/providers\\/.*\\/execute/.test(url)) throw new Error('Payment execution is forbidden in supplier regression');
        const response = await window.__supplierRegressionFetch(...args);
        if (/\\/api\\/(parties|orders)(\\/|$)/.test(url) && args[1]?.body)
          window.__savedRequest = { request: JSON.parse(args[1].body), status: response.status, response: await response.clone().json() };
        return response;
      };
    }`);
}
async function save(expectedStatus) {
  await capture();
  await browser('click', 'form.record-form button[type="submit"]');
  await browser('wait', '--fn', 'window.__savedRequest !== null');
  const result = await evaluate('window.__savedRequest');
  assert.equal(result.status, expectedStatus, JSON.stringify(result));
  return result.response;
}
async function fields() {
  return evaluate('Object.fromEntries(new FormData(document.querySelector("form.record-form")))');
}
async function details() {
  await browser('wait', '[aria-label="Company details"] h2');
  return evaluate(`document.querySelector('[aria-label="Company details"]').innerText`);
}
function report(name) {
  reports.push(name);
  console.log(`PASS ${name}`);
}

try {
  const portProbe = createServer();
  await new Promise((resolve) => portProbe.listen(0, '127.0.0.1', resolve));
  const port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: String(port),
      APP_ORIGIN: origin,
      COOKIE_SECURE: 'false',
      DATABASE_PATH: database,
      FIBER_TESTNET_SENDER_RPC_URL: '',
      FIBER_TESTNET_RECIPIENT_RPC_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (data) => {
    serverLog += data;
  });
  server.stderr.on('data', (data) => {
    serverLog += data;
  });
  let ready = false;
  for (let tries = 0; tries < 150; tries++) {
    if (server.exitCode !== null) throw new Error(`Test server stopped: ${serverLog}`);
    try {
      ready = (await fetch(`${origin}/api/health`)).ok;
    } catch {
      /* startup */
    }
    if (ready) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'Isolated test server must start');
  session = await cli([
    'session',
    'id',
    '--scope',
    'worktree',
    '--prefix',
    `supplier-regression-${randomUUID().slice(0, 8)}`,
  ]);
  await browser('open', origin);
  await browser('wait', 'input[name="name"]');
  await browser('fill', 'input[name="name"]', 'Browser regression operator');
  await browser('fill', 'input[name="email"]', 'browser-test@example.com');
  await browser('fill', 'input[name="password"]', 'isolated-browser-regression-only');
  await browser('click', 'button[type="submit"]');
  await browser('wait', 'a[href="#people"]');

  async function createCompany(kind, currency) {
    await browser('open', `${origin}/#people`);
    await browser('wait', '.add-contact-menu summary');
    await browser('click', '.add-contact-menu summary');
    await browser('click', `a[href="#${kind === 'supplier' ? 'suppliers' : 'clients'}/new"]`);
    await browser('wait', 'input[name="contactName"]');
    await browser('select', 'select[name="currency"]', currency);
    await browser('fill', 'input[name="name"]', `Browser regression ${currency} ${kind}`);
    await browser('fill', 'input[name="country"]', 'Kenya');
    await browser('fill', 'input[name="contactName"]', `${currency} Test Contact`);
    await browser('fill', 'input[name="email"]', `${currency.toLowerCase()}-${kind}@example.com`);
    await browser('fill', 'input[name="phone"]', '+254700000111');
    const saved = await save(201);
    assert.equal(saved.currency, currency);
    assert.deepEqual(saved.currencies, [currency]);
    assert.equal(saved.contactName, `${currency} Test Contact`);
    assert.equal(saved.phone, '+254700000111');
    let text = await details();
    assert.ok(text.includes(`Kenya · ${currency}`));
    assert.ok(
      text.includes(saved.contactName) && text.includes(saved.email) && text.includes(saved.phone),
    );
    await browser('reload');
    text = await details();
    assert.ok(
      text.includes(saved.contactName) && text.includes(saved.email) && text.includes(saved.phone),
    );
    report(`${currency} ${kind}: creation, contact display and full reload`);
    return saved;
  }
  const kes = await createCompany('supplier', 'KES');
  const usd = await createCompany('supplier', 'USD');
  const client = await createCompany('client', 'KES');

  for (const supplier of [kes, usd]) {
    await browser('open', `${origin}/#suppliers/${supplier.id}/edit`);
    await browser('wait', 'input[name="contactName"]');
    let restored = await fields();
    assert.equal(restored.currency, supplier.currency);
    assert.equal(restored.contactName, supplier.contactName);
    assert.equal(restored.email, supplier.email);
    assert.equal(restored.phone, supplier.phone);
    const unchanged = await save(200);
    assert.equal(unchanged.currency, supplier.currency);
    assert.equal(unchanged.contactName, supplier.contactName);
    await details();
    await browser('open', `${origin}/#suppliers/${supplier.id}/edit`);
    await browser('wait', 'input[name="contactName"]');
    await browser('fill', 'input[name="contactName"]', `${supplier.currency} Updated Contact`);
    await browser(
      'fill',
      'input[name="email"]',
      `${supplier.currency.toLowerCase()}-updated@example.com`,
    );
    await browser('fill', 'input[name="phone"]', '+254700000222');
    const edited = await save(200);
    for (const key of ['currency', 'currencies', 'name', 'country', 'methods'])
      assert.deepEqual(edited[key], supplier[key], key);
    await details();
    await browser('reload');
    const text = await details();
    assert.ok(
      text.includes(edited.contactName) &&
        text.includes(edited.email) &&
        text.includes(edited.phone),
    );
    report(
      `${supplier.currency} supplier: unchanged edit, contact-only edit and reload preserve other fields`,
    );
  }

  await browser('open', `${origin}/#orders/new`);
  await browser('wait', 'select[name="supplierId"]');
  await browser('fill', 'input[name="description"]', 'Browser regression KES order');
  await browser('select', 'select[name="clientId"]', client.id);
  await browser('select', 'select[name="supplierId"]', kes.id);
  assert.equal((await fields()).supplierCurrency, 'KES');
  await browser('fill', 'input[name="clientQuote"]', '1200');
  await browser('fill', 'input[name="supplierQuote"]', '1000');
  const order = await save(201);
  assert.equal(order.supplierCurrency, 'KES');
  report('KES order uses the saved KES supplier configuration');

  await browser('open', `${origin}/#orders/new`);
  await browser('wait', 'select[name="supplierId"]');
  await browser('fill', 'input[name="description"]', 'Unsupported currency regression');
  await browser('select', 'select[name="clientId"]', client.id);
  await browser('select', 'select[name="supplierId"]', kes.id);
  await browser('select', 'select[name="supplierCurrency"]', 'USD');
  const rejection = await save(400);
  assert.match(rejection.fields.supplierCurrency, /USD/);
  assert.match(rejection.fields.supplierCurrency, /KES/);
  const displayedError = await evaluate('document.querySelector("[role=alert]").innerText');
  assert.match(displayedError, /confirm|accept|edit|update/i);
  report('Unsupported quotation currency is rejected with visible guidance');

  // Only alter a fixture in this disposable database to model a legacy import.
  const legacyDb = new DatabaseSync(database);
  try {
    legacyDb
      .prepare('UPDATE parties SET currency=?,currencies=? WHERE id=?')
      .run('', 'not-json', usd.id);
  } finally {
    legacyDb.close();
  }
  await browser('open', `${origin}/#suppliers/${usd.id}`);
  // The fixture changed below the API, so reload the workspace snapshot explicitly.
  await browser('reload');
  assert.match(await details(), /currency.*review/i);
  await browser('open', `${origin}/#suppliers/${usd.id}/edit`);
  await browser('wait', 'select[name="currency"]');
  assert.equal(await evaluate('document.querySelector("select[name=currency]").value'), '');
  assert.equal(
    await evaluate('document.querySelector("select[name=currency]").checkValidity()'),
    false,
  );
  await browser('select', 'select[name="currency"]', 'USD');
  const repaired = await save(200);
  assert.equal(repaired.currency, 'USD');
  assert.equal(repaired.contactName, 'USD Updated Contact');
  report('Legacy missing currency requires explicit correction and preserves contact data');
  const checkDb = new DatabaseSync(database, { readOnly: true });
  try {
    assert.equal(checkDb.prepare('SELECT count(*) n FROM payments').get().n, 0);
  } finally {
    checkDb.close();
  }
  console.log(
    JSON.stringify({
      passed: reports.length,
      paymentsCreated: 0,
      fundsSent: false,
      isolatedDatabase: true,
    }),
  );
} finally {
  if (session) await browser('close').catch(() => {});
  if (server && server.exitCode === null) {
    await new Promise((resolve) => {
      server.once('exit', resolve);
      server.kill('SIGTERM');
    });
  }
  rmSync(folder, { recursive: true, force: true });
}
