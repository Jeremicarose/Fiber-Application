import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response, NextFunction } from 'express';
import type { User } from '../shared/domain.js';
import { AppError, type DB } from './database.js';
const scrypt = promisify(scryptCallback);
export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return `${salt}:${key.toString('hex')}`;
}
export async function verifyPassword(password: string, hash: string) {
  const [salt, stored] = hash.split(':');
  const key = (await scrypt(password, salt, 64)) as Buffer;
  return timingSafeEqual(key, Buffer.from(stored, 'hex'));
}
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export function sessionHash(req: Request) {
  const token = req.headers.cookie
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith('af_session='))
    ?.slice(11);
  return token ? hashToken(token) : '';
}
export function createSession(db: DB, res: Response, userId: string, secure: boolean) {
  const token = randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expiresAt < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(
    hashToken(token),
    userId,
    Date.now() + 12 * 60 * 60 * 1000,
  );
  res.cookie('af_session', token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}
export function auth(db: DB) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = db
      .prepare(
        'SELECT u.id, u.name, u.email, u.role FROM users u JOIN sessions s ON s.userId=u.id WHERE s.hash=? AND s.expiresAt>?',
      )
      .get(sessionHash(req), Date.now());
    if (!user) return next(new AppError(401, 'Sign in to continue.'));
    res.locals.user = user as unknown as User;
    next();
  };
}
export const requireRole =
  (...roles: User['role'][]) =>
  (_req: Request, res: Response, next: NextFunction) => {
    if (!roles.includes((res.locals.user as User).role))
      return next(new AppError(403, 'Your account does not have permission to make this change.'));
    next();
  };
