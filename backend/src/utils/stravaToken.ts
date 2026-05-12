import axios from 'axios';
import { prisma } from './prisma.js';

/**
 * Returns a valid Strava access token for the given user.
 * If the current token has expired (or is about to expire in <5 mins),
 * it will automatically use the refresh token to get a new one and
 * persist it to the database before returning.
 */
export async function getValidAccessToken(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { accessToken: true, refreshToken: true, tokenExpiresAt: true }
  });

  if (!user || !user.accessToken || !user.refreshToken) {
    throw new Error('Strava connection required. Please re-connect your account.');
  }

  // Check if token is still valid (with a 5-minute buffer)
  const fiveMinutesFromNow = new Date(Date.now() + 5 * 60 * 1000);
  const isExpired = !user.tokenExpiresAt || user.tokenExpiresAt <= fiveMinutesFromNow;

  if (!isExpired) {
    // Token is still valid, return it directly
    return user.accessToken;
  }

  // Token is expired or about to expire — refresh it
  // Note: We do NOT log userId here to avoid leaking PII into log aggregators
  console.log('[stravaToken] Access token expired, refreshing...');

  const response = await axios.post('https://www.strava.com/oauth/token', {
    client_id: process.env.STRAVA_CLIENT_ID,
    client_secret: process.env.STRAVA_CLIENT_SECRET,
    refresh_token: user.refreshToken,
    grant_type: 'refresh_token'
  });

  const { access_token, refresh_token: new_refresh_token, expires_at } = response.data;

  // Persist the new tokens to the database
  await prisma.user.update({
    where: { id: userId },
    data: {
      accessToken: access_token,
      refreshToken: new_refresh_token,
      // Strava returns expires_at as a Unix timestamp (seconds)
      tokenExpiresAt: new Date(expires_at * 1000)
    }
  });

  console.log('[stravaToken] Token refreshed successfully.');
  return access_token;
}
