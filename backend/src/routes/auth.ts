import type { FastifyInstance } from 'fastify';
import axios from 'axios';
import { randomBytes } from 'crypto';
import bcrypt from 'bcrypt';
import { prisma } from '../utils/prisma.js';

const SALT_ROUNDS = 12;

export default async function authRoutes(server: FastifyInstance) {

  // Tighter rate limit on auth endpoints
  const authRateLimitConfig = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

  // ─── 1. Register (app-level) ───────────────────────────────────────────────
  server.post('/auth/register', authRateLimitConfig, async (request, reply) => {
    const { email, password } = request.body as { email?: string; password?: string };

    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required.' });
    }
    if (typeof email !== 'string' || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply.status(400).send({ error: 'Please provide a valid email address.' });
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
      return reply.status(400).send({ error: 'Password must be between 8 and 72 characters.' });
    }

    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (existing) {
      return reply.status(409).send({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await prisma.user.create({
      data: { email: email.toLowerCase(), passwordHash },
      select: { id: true, email: true, stravaId: true }
    });

    reply.setCookie('userId', user.id, {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30 // 30 days
    });

    return { success: true, user };
  });

  // ─── 2. Login (app-level) ──────────────────────────────────────────────────
  server.post('/auth/login', authRateLimitConfig, async (request, reply) => {
    const { email, password } = request.body as { email?: string; password?: string };

    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required.' });
    }
    if (typeof email !== 'string' || typeof password !== 'string') {
      return reply.status(400).send({ error: 'Invalid input types.' });
    }
    if (password.length > 72 || email.length > 255) {
      return reply.status(400).send({ error: 'Invalid email or password.' });
    }

    const user = await prisma.user.findUnique({
      where: { email: (email as string).toLowerCase() },
      select: { id: true, email: true, passwordHash: true, stravaId: true }
    });

    // Use constant-time comparison to prevent timing attacks
    const validPassword = user
      ? await bcrypt.compare(password as string, user.passwordHash)
      : await bcrypt.compare(password as string, '$2b$12$invalidhashpaddingtowastetime00');

    if (!user || !validPassword) {
      return reply.status(401).send({ error: 'Invalid email or password.' });
    }

    reply.setCookie('userId', user.id, {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30 // 30 days
    });

    return { success: true, user: { id: user.id, email: user.email, stravaId: user.stravaId } };
  });

  // ─── 3. Connect Strava (REQUIRES app session) ─────────────────────────────
  server.get('/auth/strava', authRateLimitConfig, async (request, reply) => {
    // Gate: user must be logged into the app first
    const userId = request.cookies.userId;
    if (!userId) {
      return reply.status(401).send({ error: 'You must be logged in before connecting Strava.' });
    }

    // Verify user exists in DB
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) {
      reply.clearCookie('userId', { path: '/' });
      return reply.status(401).send({ error: 'Session invalid. Please log in again.' });
    }

    const clientId = process.env.STRAVA_CLIENT_ID;
    const redirectUri = encodeURIComponent(
      process.env.STRAVA_REDIRECT_URI || 'http://localhost:3000/auth/callback'
    );
    const scope = 'activity:read_all';

    // Generate CSRF-safe state token
    const state = randomBytes(32).toString('hex');

    reply.setCookie('oauth_state', state, {
      path: '/auth/callback',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 10 // 10 minutes
    });

    const stravaAuthUrl = `https://www.strava.com/oauth/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=code&scope=${scope}&state=${state}`;
    return reply.redirect(stravaAuthUrl);
  });

  // ─── 4. Strava OAuth Callback ─────────────────────────────────────────────
  server.get('/auth/callback', async (request, reply) => {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    const { code, error, state } = request.query as { code?: string; error?: string; state?: string };

    // Must be logged into the app
    const userId = request.cookies.userId;
    if (!userId) {
      server.log.warn('Strava callback reached without an app session — possible direct access.');
      return reply.redirect(`${frontendUrl}/?error=not_authenticated`);
    }

    // CSRF state check
    const storedState = request.cookies.oauth_state;
    if (!storedState || !state || storedState !== state) {
      server.log.warn('OAuth state mismatch — possible CSRF attack attempt');
      return reply.redirect(`${frontendUrl}/?error=state_mismatch`);
    }
    reply.clearCookie('oauth_state', { path: '/auth/callback' });

    if (error || !code) {
      server.log.error({ err: error }, 'Strava OAuth Error');
      return reply.redirect(`${frontendUrl}/dashboard?error=auth_failed`);
    }

    try {
      const tokenResponse = await axios.post('https://www.strava.com/oauth/token', {
        client_id: process.env.STRAVA_CLIENT_ID,
        client_secret: process.env.STRAVA_CLIENT_SECRET,
        code,
        grant_type: 'authorization_code'
      });

      const { access_token, refresh_token, expires_at, athlete } = tokenResponse.data;
      const stravaId = athlete.id.toString();

      // Check that this Strava account isn't already linked to a DIFFERENT user
      const existingLink = await prisma.user.findUnique({ where: { stravaId } });
      if (existingLink && existingLink.id !== userId) {
        server.log.warn(`Strava account ${stravaId} already linked to user ${existingLink.id}`);
        return reply.redirect(`${frontendUrl}/dashboard?error=strava_already_linked`);
      }

      // Link (or update) Strava tokens on the currently logged-in user
      await prisma.user.update({
        where: { id: userId },
        data: {
          stravaId,
          accessToken: access_token,
          refreshToken: refresh_token,
          tokenExpiresAt: new Date(expires_at * 1000)
        }
      });

      return reply.redirect(`${frontendUrl}/dashboard?strava=connected`);

    } catch (err: any) {
      server.log.error('Failed to exchange Strava token');
      return reply.redirect(`${frontendUrl}/dashboard?error=token_exchange_failed`);
    }
  });

  // ─── 5. Whoami ────────────────────────────────────────────────────────────
  server.get('/auth/me', async (request, reply) => {
    const userId = request.cookies.userId;
    if (!userId) return reply.status(401).send({ error: 'Not authenticated' });

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, stravaId: true, height: true, weight: true, age: true, gender: true }
    });

    if (!user) return reply.status(401).send({ error: 'User not found' });
    return { user };
  });

  // ─── 6. Logout ────────────────────────────────────────────────────────────
  server.post('/auth/logout', async (request, reply) => {
    reply.clearCookie('userId', { path: '/' });
    return { success: true };
  });
}
