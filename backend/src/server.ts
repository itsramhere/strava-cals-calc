import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import * as dotenv from 'dotenv';
import { prisma } from './utils/prisma.js';

dotenv.config();

// --- Fix #1: Crash on startup if critical secrets are missing ---
const COOKIE_SECRET = process.env.COOKIE_SECRET;
if (!COOKIE_SECRET) {
  console.error('FATAL: COOKIE_SECRET environment variable is not set. Refusing to start.');
  process.exit(1);
}
if (!process.env.STRAVA_CLIENT_ID || !process.env.STRAVA_CLIENT_SECRET) {
  console.error('FATAL: STRAVA_CLIENT_ID or STRAVA_CLIENT_SECRET is not set. Refusing to start.');
  process.exit(1);
}

const server = Fastify({ logger: true });

// Register plugins
server.register(cors, {
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
});

server.register(cookie, {
  secret: COOKIE_SECRET, // Now guaranteed to be a real secret
});

// --- Fix #4: Global rate limiting — 100 requests per minute per IP ---
server.register(rateLimit, {
  global: true,
  max: 100,
  timeWindow: '1 minute',
  errorResponseBuilder: () => ({
    error: 'Too many requests. Please slow down.'
  })
});

// Import Routes
import authRoutes from './routes/auth.js';
import apiRoutes from './routes/api.js';

// Register Route files
server.register(authRoutes);
server.register(apiRoutes);

// Basic health check (non-sensitive — no DB info)
server.get('/', async (request, reply) => {
  return { status: 'ok', message: 'Strava Backend is running!' };
});
// Note: /db-test removed — it was a public unauthenticated route leaking DB metadata (Fix #5)

const start = async () => {
  try {
    const port = parseInt(process.env.PORT || '3000', 10);
    await server.listen({ port, host: '0.0.0.0' });
    console.log(`Server running at http://localhost:${port}`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();
