import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import type { UserRole } from '../../../shared/schema.js';
import { APP_CONFIG } from '../config.js';

export interface AuthTokenPayload {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
}

export const AUTH_COOKIE_NAME = 'vm_token';

/**
 * Signs an HTTP-only session JWT for the authenticated user.
 */
export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, APP_CONFIG.jwtSecret, { expiresIn: '7d' });
}

/**
 * Attaches an HTTP-only, SameSite=Lax JWT cookie to the Express response.
 */
export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: APP_CONFIG.nodeEnv === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

/**
 * Extracts and verifies the JWT from either the HTTP-only cookie or `Authorization: Bearer`.
 */
export function attachAuthUser(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): void {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const token = cookieToken || bearerToken;

  if (token) {
    try {
      const decoded = jwt.verify(token, APP_CONFIG.jwtSecret) as AuthTokenPayload;
      req.user = {
        id: decoded.id,
        email: decoded.email,
        name: decoded.name,
        role: decoded.role,
      };
    } catch {
      req.user = undefined;
    }
  }
  next();
}

/**
 * Enforces an authenticated session; responds with 401 if missing.
 */
export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  next();
}

/**
 * Enforces Security Desk Admin role; responds with 401 if unauthenticated or 403 if non-admin.
 */
export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.role !== 'ADMIN') {
    res.status(403).json({ error: 'Forbidden: Security Desk Admin privileges required.' });
    return;
  }
  next();
}

/**
 * Rate limiter protecting authentication endpoints from credential stuffing.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication requests. Please try again shortly.' },
});

/**
 * Rate limiter protecting Gatekeeper verification endpoints from automated brute-force guessing.
 */
export const verificationRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Verification rate limit exceeded. Please wait before retrying.' },
});
