import type { CookieOptions, NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from './config.js';
import { pool } from './db.js';

export const SESSION_COOKIE = 'vstep_admin_session';

export interface AdminSession {
  userId: string;
  email: string;
  role: 'admin';
}

declare global {
  namespace Express {
    interface Request {
      admin?: AdminSession;
    }
  }
}

const cookieOptions: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: config.cookieSecure,
  path: '/',
  maxAge: 8 * 60 * 60 * 1000,
};

export function setSessionCookie(response: Response, session: AdminSession): void {
  const token = jwt.sign(
    { email: session.email, role: session.role },
    config.authSecret,
    {
      subject: session.userId,
      audience: 'vstep-admin',
      issuer: 'vstep-master',
      algorithm: 'HS256',
      expiresIn: '8h',
    },
  );
  response.cookie(SESSION_COOKIE, token, cookieOptions);
}

export function clearSessionCookie(response: Response): void {
  const { maxAge: _maxAge, ...clearOptions } = cookieOptions;
  response.clearCookie(SESSION_COOKIE, clearOptions);
}

function decodeSession(request: Request): AdminSession | null {
  const token = request.cookies?.[SESSION_COOKIE];
  if (!token || typeof token !== 'string') return null;

  try {
    const payload = jwt.verify(token, config.authSecret, {
      audience: 'vstep-admin',
      issuer: 'vstep-master',
      algorithms: ['HS256'],
    });
    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      payload.role !== 'admin'
    ) {
      return null;
    }
    return { userId: payload.sub, email: payload.email, role: 'admin' };
  } catch {
    return null;
  }
}

export async function currentAdmin(request: Request): Promise<AdminSession | null> {
  const session = decodeSession(request);
  if (!session) return null;

  const result = await pool.query<{ id: string; email: string }>(
    `SELECT id, email FROM public.app_users WHERE id = $1 AND role = 'admin'`,
    [session.userId],
  );
  const user = result.rows[0];
  if (!user) return null;
  return { userId: user.id, email: user.email, role: 'admin' };
}

export async function requireAdmin(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const admin = await currentAdmin(request);
    if (!admin) {
      response.status(401).json({ message: 'Bạn cần đăng nhập bằng tài khoản admin.' });
      return;
    }
    request.admin = admin;
    next();
  } catch (error) {
    next(error);
  }
}
