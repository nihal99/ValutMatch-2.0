import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import {
  demoLoginSchema,
  loginSchema,
  registerSchema,
  supabaseSessionSchema,
} from '../../../shared/validation.js';
import { getRepo } from '../db/index.js';
import {
  AUTH_COOKIE_NAME,
  authRateLimiter,
  setAuthCookie,
  signAuthToken,
  type AuthenticatedRequest,
} from '../middleware/auth.js';

export const authRouter = Router();

authRouter.get('/me', async (req: AuthenticatedRequest, res) => {
  if (!req.user) {
    res.json({ user: null });
    return;
  }
  const repo = getRepo();
  const dbUser = await repo.findUserById(req.user.id);
  if (!dbUser) {
    res.json({ user: null });
    return;
  }
  res.json({
    user: {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
      karma: dbUser.karma,
      authProvider: dbUser.authProvider,
    },
  });
});

authRouter.post('/register', authRateLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid signup payload.' });
    return;
  }

  const repo = getRepo();
  const existing = await repo.findUserByEmail(parsed.data.email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const created = await repo.createUser({
    id: `user-${crypto.randomUUID().slice(0, 8)}`,
    email: parsed.data.email.toLowerCase(),
    name: parsed.data.name,
    passwordHash,
    role: 'USER',
    karma: 0,
    authProvider: 'local',
    createdAt: new Date(),
  });

  const token = signAuthToken({
    id: created.id,
    email: created.email,
    name: created.name,
    role: created.role,
  });
  setAuthCookie(res, token);

  res.status(201).json({
    user: {
      id: created.id,
      email: created.email,
      name: created.name,
      role: created.role,
      karma: created.karma,
      authProvider: created.authProvider,
    },
  });
});

authRouter.post('/login', authRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const repo = getRepo();
  const user = await repo.findUserByEmail(parsed.data.email);
  if (!user) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const matches = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!matches) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signAuthToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  });
  setAuthCookie(res, token);

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      karma: user.karma,
      authProvider: user.authProvider,
    },
  });
});

authRouter.post('/demo', async (req, res) => {
  const parsed = demoLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid demo role requested.' });
    return;
  }

  const repo = getRepo();
  const targetId = parsed.data.role === 'ADMIN' ? 'user-admin-1' : 'user-student-1';
  const user = await repo.findUserById(targetId);
  if (!user) {
    res.status(404).json({ error: 'Demo profile not found.' });
    return;
  }

  const token = signAuthToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  });
  setAuthCookie(res, token);

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      karma: user.karma,
      authProvider: user.authProvider,
    },
  });
});

authRouter.post('/supabase', authRateLimiter, async (req, res) => {
  const parsed = supabaseSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Supabase OAuth session payload.' });
    return;
  }

  const repo = getRepo();
  let user = await repo.findUserByEmail(parsed.data.email);
  if (!user) {
    const placeholderHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
    user = await repo.createUser({
      id: `user-${crypto.randomUUID().slice(0, 8)}`,
      email: parsed.data.email.toLowerCase(),
      name: parsed.data.name,
      passwordHash: placeholderHash,
      role: 'USER',
      karma: 0,
      authProvider: 'google',
      createdAt: new Date(),
    });
  }

  const token = signAuthToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  });
  setAuthCookie(res, token);

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      karma: user.karma,
      authProvider: user.authProvider,
    },
  });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});
