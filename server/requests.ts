import { createHash } from 'node:crypto';
import { AppError, transaction, type DB } from './database.js';
import type { User } from '../shared/domain.js';
// Canonical JSON ensures a reordered object is the same request.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical((value as Record<string, unknown>)[k]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}
export async function recordedAsyncMutation<T>(
  db: DB,
  user: User,
  route: string,
  input: unknown,
  key: string | undefined,
  perform: () => T | Promise<T>,
): Promise<T> {
  const fingerprint = createHash('sha256')
    .update(route + '\n' + canonical(input))
    .digest('hex');
  const requestKey = key || fingerprint;
  if (requestKey.length > 200) throw new AppError(400, 'The submission identifier is too long.');
  const prior = db
    .prepare('SELECT fingerprint,result FROM mutation_requests WHERE actorId=? AND requestKey=?')
    .get(user.id, requestKey);
  if (prior) {
    if (prior.fingerprint !== fingerprint)
      throw new AppError(
        409,
        'This submission was already used for different information. Review the record before submitting again.',
      );
    return JSON.parse(prior.result as string) as T;
  }
  const result = await perform();
  transaction(db, () => {
    const again = db
      .prepare('SELECT fingerprint,result FROM mutation_requests WHERE actorId=? AND requestKey=?')
      .get(user.id, requestKey);
    if (again) {
      if (again.fingerprint !== fingerprint)
        throw new AppError(
          409,
          'This submission was already used for different information. Review the record before submitting again.',
        );
      return;
    }
    db.prepare('INSERT INTO mutation_requests VALUES (?,?,?,?,?)').run(
      user.id,
      requestKey,
      fingerprint,
      JSON.stringify(result),
      new Date().toISOString(),
    );
  });
  const stored = db
    .prepare('SELECT result FROM mutation_requests WHERE actorId=? AND requestKey=?')
    .get(user.id, requestKey);
  return (stored ? JSON.parse(stored.result as string) : result) as T;
}

// Database-only actions and their replay receipt must commit together.
export function recordedMutation<T>(
  db: DB,
  user: User,
  route: string,
  input: unknown,
  key: string | undefined,
  perform: () => T,
): T {
  const fingerprint = createHash('sha256')
    .update(route + '\n' + canonical(input))
    .digest('hex');
  const requestKey = key || fingerprint;
  if (requestKey.length > 200) throw new AppError(400, 'The submission identifier is too long.');
  return transaction(db, () => {
    const prior = db
      .prepare('SELECT fingerprint,result FROM mutation_requests WHERE actorId=? AND requestKey=?')
      .get(user.id, requestKey);
    if (prior) {
      if (prior.fingerprint !== fingerprint)
        throw new AppError(
          409,
          'This submission was already used for different information. Review the record before submitting again.',
        );
      return JSON.parse(prior.result as string) as T;
    }
    const result = perform();
    db.prepare('INSERT INTO mutation_requests VALUES (?,?,?,?,?)').run(
      user.id,
      requestKey,
      fingerprint,
      JSON.stringify(result),
      new Date().toISOString(),
    );
    return result;
  });
}
