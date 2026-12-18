import { randomBytes, randomUUID } from 'node:crypto';
import type { User } from '../shared/domain.js';
import { passwordHash } from './auth.js';
import { insert, transaction, type DB } from './database.js';
import { seedDemo } from './seed.js';
import { createComparison, initializeComparison, readComparison } from './supplier-comparison.js';

export type DemoCredentials = {
  finance: { email: string; password: string; name: string };
  approver: { email: string; password: string; name: string };
};

export function isDemoMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.DEMO_MODE === 'true';
}

function readDemoPassword(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name] || '';
  if (value.length < 12) {
    throw new Error(`DEMO_MODE=true requires ${name} with at least 12 characters.`);
  }
  return value;
}

export function demoCredentialsFromEnv(env: NodeJS.ProcessEnv = process.env): DemoCredentials {
  return {
    finance: {
      email: (env.DEMO_FINANCE_EMAIL || 'finance@akeenah.example').trim().toLowerCase(),
      password: readDemoPassword(env, 'DEMO_FINANCE_PASSWORD'),
      name: 'Judge finance',
    },
    approver: {
      email: (env.DEMO_APPROVER_EMAIL || 'approver@akeenah.example').trim().toLowerCase(),
      password: readDemoPassword(env, 'DEMO_APPROVER_PASSWORD'),
      name: 'Judge approver',
    },
  };
}

export async function ensureDemoSetup(db: DB, env: NodeJS.ProcessEnv = process.env) {
  const creds = demoCredentialsFromEnv(env);
  if (creds.finance.email === creds.approver.email) {
    throw new Error('DEMO_FINANCE_EMAIL and DEMO_APPROVER_EMAIL must be different.');
  }

  const findUser = (email: string) =>
    db.prepare('SELECT id, name, email, role FROM users WHERE email = ?').get(email) as
      User | undefined;

  // Keep seed ownership on an internal admin account with a random unshared password.
  const ownerEmail = 'demo-owner@akeenah.invalid';
  const existingAdmin = db
    .prepare("SELECT id, name, email, role FROM users WHERE role = 'admin' LIMIT 1")
    .get() as User | undefined;

  const ownerHash = existingAdmin
    ? null
    : await passwordHash(randomBytes(32).toString('base64url'));
  const financeHash = findUser(creds.finance.email)
    ? null
    : await passwordHash(creds.finance.password);
  const approverHash = findUser(creds.approver.email)
    ? null
    : await passwordHash(creds.approver.password);

  let createdUsers = 0;
  let owner: User;
  transaction(db, () => {
    if (existingAdmin) {
      owner = existingAdmin;
    } else {
      owner = {
        id: randomUUID(),
        name: 'Demo owner',
        email: ownerEmail,
        role: 'admin',
      };
      insert(db, 'users', { ...owner, passwordHash: ownerHash! });
      createdUsers++;
    }

    if (!findUser(creds.finance.email)) {
      insert(db, 'users', {
        id: randomUUID(),
        name: creds.finance.name,
        email: creds.finance.email,
        role: 'finance',
        passwordHash: financeHash!,
      });
      createdUsers++;
    }

    if (!findUser(creds.approver.email)) {
      insert(db, 'users', {
        id: randomUUID(),
        name: creds.approver.name,
        email: creds.approver.email,
        role: 'approver',
        passwordHash: approverHash!,
      });
      createdUsers++;
    }
  });

  const seededDemo = seedDemo(db, owner!);
  initializeComparison(db);
  const createdComparison = !readComparison(db);
  if (createdComparison) createComparison(db, owner!);

  return { createdUsers, seededDemo, createdComparison };
}
