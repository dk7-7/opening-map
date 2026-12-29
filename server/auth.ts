import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import type { AuthUser } from './db.js';

const SESSION_COOKIE = 'openingmap_session';
const OAUTH_STATE_COOKIE = 'openingmap_oauth_state';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const STATE_MAX_AGE_SECONDS = 60 * 10; // 10 minutes

const ephemeralSecret = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || ephemeralSecret;
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function resolveRedirectUri(req: Request): string {
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && !appUrl.includes('MY_APP_URL')) {
    return `${appUrl.replace(/\/+$/, '')}/api/auth/google/callback`;
  }
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol;
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host');
  return `${proto}://${host}/api/auth/google/callback`;
}

export function createOAuthClient(req: Request): OAuth2Client {
  return new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID?.trim(),
    process.env.GOOGLE_CLIENT_SECRET?.trim(),
    resolveRedirectUri(req)
  );
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
}

function isHttpsRequest(req: Request): boolean {
  const forwarded = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  return req.secure || forwarded === 'https';
}

export function setOAuthStateCookie(req: Request, res: Response): string {
  const state = crypto.randomBytes(24).toString('base64url');
  const secure = isHttpsRequest(req) ? '; Secure' : '';
  res.append(
    'Set-Cookie',
    `${OAUTH_STATE_COOKIE}=${encodeURIComponent(state)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${STATE_MAX_AGE_SECONDS}${secure}`
  );
  return state;
}

export function consumeAndVerifyOAuthState(req: Request, res: Response, stateParam: string): boolean {
  const cookies = parseCookies(req);
  const expected = cookies[OAUTH_STATE_COOKIE];
  const secure = isHttpsRequest(req) ? '; Secure' : '';
  res.append('Set-Cookie', `${OAUTH_STATE_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
  if (!expected || !stateParam) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(stateParam);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function setSessionCookie(req: Request, res: Response, user: AuthUser): void {
  const exp = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  const payloadB64 = Buffer.from(JSON.stringify({ user, exp }), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  const token = `${payloadB64}.${sig}`;
  const secure = isHttpsRequest(req) ? '; Secure' : '';
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`
  );
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req) ? '; Secure' : '';
  res.append('Set-Cookie', `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

export function getSessionUser(req: Request): AuthUser | null {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx === -1) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64);
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      user?: AuthUser;
      exp?: number;
    };
    if (!parsed.user?.id || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}
