import express, { type Express, type Request, type Response } from 'express';
import {
  clearSessionCookie,
  consumeAndVerifyOAuthState,
  createOAuthClient,
  getSessionUser,
  isGoogleAuthConfigured,
  setOAuthStateCookie,
  setSessionCookie,
} from './auth.js';
import {
  ensureSchema,
  getPlayerData,
  isDbConfigured,
  savePlayerData,
  upsertUser,
  type PlayerDataPayload,
} from './db.js';

const LICHESS_EXPLORER_ORIGIN = 'https://explorer.lichess.ovh';
const CACHE_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const MAX_CACHE_ENTRIES = 500;

interface CachedEntry {
  expiresAt: number;
  payload: unknown;
}

const explorerCache = new Map<string, CachedEntry>();

function isValidFen(fen: string): boolean {
  if (!fen || fen.length > 120) return false;
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 2) return false;
  const board = parts[0];
  if (!/^[1-8pnbrqkPNBRQK/]+$/.test(board)) return false;
  if (board.split('/').length !== 8) return false;
  return true;
}

function setCached(key: string, payload: unknown): void {
  if (explorerCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = explorerCache.keys().next().value;
    if (firstKey) explorerCache.delete(firstKey);
  }
  explorerCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    payload,
  });
}

/** Create the Express app with all OpeningMap API routes (shared by local server and Vercel). */
export function createApiApp(): Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = getSessionUser(req);
    res.json({
      configured: isGoogleAuthConfigured(),
      dbConfigured: isDbConfigured(),
      user,
    });
  });

  app.get('/api/auth/google', (req: Request, res: Response) => {
    if (!isGoogleAuthConfigured()) {
      res.status(503).json({
        error: 'Google Sign-In is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
      });
      return;
    }

    const client = createOAuthClient(req);
    const state = setOAuthStateCookie(req, res);
    const authUrl = client.generateAuthUrl({
      access_type: 'online',
      scope: ['openid', 'email', 'profile'],
      state,
      prompt: 'select_account',
    });
    res.redirect(authUrl);
  });

  app.get('/api/auth/google/callback', async (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!isGoogleAuthConfigured()) {
      res.redirect('/?authError=not_configured');
      return;
    }

    if (!code || !consumeAndVerifyOAuthState(req, res, state)) {
      res.redirect('/?authError=invalid_state');
      return;
    }

    try {
      const client = createOAuthClient(req);
      const { tokens } = await client.getToken(code);
      if (!tokens.id_token) {
        res.redirect('/?authError=missing_token');
        return;
      }

      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: process.env.GOOGLE_CLIENT_ID?.trim(),
      });
      const payload = ticket.getPayload();
      if (!payload?.sub || !payload.email) {
        res.redirect('/?authError=invalid_profile');
        return;
      }

      const user = {
        id: payload.sub,
        email: payload.email,
        name: payload.name || payload.email.split('@')[0],
        picture: payload.picture,
      };

      if (isDbConfigured()) {
        await ensureSchema();
        await upsertUser(user);
      }

      setSessionCookie(req, res, user);
      res.redirect('/');
    } catch (err) {
      console.error('Google OAuth callback error:', err);
      res.redirect('/?authError=oauth_failed');
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/player-data', async (req: Request, res: Response) => {
    const user = getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!isDbConfigured()) {
      res.status(503).json({ error: 'Turso database is not configured.' });
      return;
    }

    try {
      await ensureSchema();
      const data = await getPlayerData(user.id);
      res.json({ data });
    } catch (err) {
      console.error('Failed to load player data from Turso:', err);
      res.status(500).json({ error: 'Failed to load player data.' });
    }
  });

  app.put('/api/player-data', async (req: Request, res: Response) => {
    const user = getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!isDbConfigured()) {
      res.status(503).json({ error: 'Turso database is not configured.' });
      return;
    }

    const body = req.body as Partial<PlayerDataPayload> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid player data payload.' });
      return;
    }

    try {
      await ensureSchema();
      const updatedAt = await savePlayerData(user.id, {
        progressMap: body.progressMap && typeof body.progressMap === 'object' ? body.progressMap : {},
        activityLog: body.activityLog && typeof body.activityLog === 'object' ? body.activityLog : {},
        lastSession: body.lastSession && typeof body.lastSession === 'object' ? body.lastSession : null,
        preferences: body.preferences ?? {
          theme: 'dark',
          boardTheme: 'sage',
          muted: false,
          preferredSide: 'white',
        },
      });
      res.json({ ok: true, updatedAt });
    } catch (err) {
      console.error('Failed to save player data to Turso:', err);
      res.status(500).json({ error: 'Failed to save player data.' });
    }
  });

  app.get('/api/explorer', async (req: Request, res: Response) => {
    const rawFen = typeof req.query.fen === 'string' ? req.query.fen.trim() : '';
    if (!isValidFen(rawFen)) {
      res.status(400).json({ available: false, reason: 'Invalid chess position (FEN).', white: 0, draws: 0, black: 0, moves: [] });
      return;
    }

    const token = process.env.LICHESS_TOKEN?.trim();
    if (!token) {
      res.json({
        available: false,
        reason: 'Live opening explorer stats are optional — set LICHESS_TOKEN in Secrets to enable win/draw/loss bars.',
        white: 0,
        draws: 0,
        black: 0,
        moves: [],
      });
      return;
    }

    const cacheKey = rawFen.split(/\s+/).slice(0, 4).join(' ');
    const cached = explorerCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ ...(cached.payload as Record<string, unknown>), cached: true });
      return;
    }

    try {
      const url = new URL('/masters', LICHESS_EXPLORER_ORIGIN);
      url.searchParams.set('fen', rawFen);
      url.searchParams.set('moves', '8');
      url.searchParams.set('topGames', '0');

      const upstream = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!upstream.ok) {
        res.json({
          available: false,
          reason: `Lichess Opening Explorer returned ${upstream.status}. Trainer continues without statistics.`,
          white: 0,
          draws: 0,
          black: 0,
          moves: [],
        });
        return;
      }

      const data = (await upstream.json()) as {
        white?: number;
        draws?: number;
        black?: number;
        moves?: Array<{ uci: string; san: string; white: number; draws: number; black: number; averageRating?: number }>;
      };

      const payload = {
        available: true,
        cached: false,
        white: Number(data.white ?? 0),
        draws: Number(data.draws ?? 0),
        black: Number(data.black ?? 0),
        moves: Array.isArray(data.moves)
          ? data.moves.slice(0, 8).map((m) => ({
              uci: String(m.uci),
              san: String(m.san),
              white: Number(m.white ?? 0),
              draws: Number(m.draws ?? 0),
              black: Number(m.black ?? 0),
              averageRating: m.averageRating ? Number(m.averageRating) : undefined,
            }))
          : [],
      };

      setCached(cacheKey, payload);
      res.json(payload);
    } catch {
      res.json({
        available: false,
        reason: 'Opening statistics are temporarily unreachable. Trainer works offline without them.',
        white: 0,
        draws: 0,
        black: 0,
        moves: [],
      });
    }
  });

  return app;
}
