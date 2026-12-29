import { createClient, type Client } from '@libsql/client';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  picture?: string;
}

export interface PlayerPreferences {
  theme: 'light' | 'dark';
  boardTheme: 'sage' | 'classic';
  muted: boolean;
  preferredSide: 'white' | 'black';
}

export interface PlayerDataPayload {
  progressMap: Record<string, unknown>;
  activityLog: Record<string, number>;
  lastSession: Record<string, unknown> | null;
  preferences: PlayerPreferences;
  updatedAt?: string;
}

let cachedClient: Client | null | undefined;
let schemaReadyPromise: Promise<void> | null = null;

export function isDbConfigured(): boolean {
  return Boolean(process.env.TURSO_DATABASE_URL?.trim());
}

export function getDbClient(): Client | null {
  if (cachedClient !== undefined) return cachedClient;

  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (!url) {
    cachedClient = null;
    return null;
  }

  const authToken = process.env.TURSO_AUTH_TOKEN?.trim();
  cachedClient = createClient({
    url,
    ...(authToken ? { authToken } : {}),
  });
  return cachedClient;
}

export async function ensureSchema(): Promise<void> {
  const client = getDbClient();
  if (!client) return;

  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      await client.execute(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          name TEXT NOT NULL,
          picture TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS player_data (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          progress_json TEXT NOT NULL DEFAULT '{}',
          activity_json TEXT NOT NULL DEFAULT '{}',
          last_session_json TEXT,
          preferences_json TEXT NOT NULL DEFAULT '{}',
          updated_at TEXT NOT NULL
        )
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }

  return schemaReadyPromise;
}

export async function upsertUser(user: AuthUser): Promise<void> {
  const client = getDbClient();
  if (!client) return;
  await ensureSchema();

  const now = new Date().toISOString();
  await client.execute({
    sql: `
      INSERT INTO users (id, email, name, picture, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        email = excluded.email,
        name = excluded.name,
        picture = excluded.picture,
        updated_at = excluded.updated_at
    `,
    args: [user.id, user.email, user.name, user.picture ?? null, now, now],
  });
}

export async function getPlayerData(userId: string): Promise<PlayerDataPayload | null> {
  const client = getDbClient();
  if (!client) return null;
  await ensureSchema();

  const result = await client.execute({
    sql: `
      SELECT progress_json, activity_json, last_session_json, preferences_json, updated_at
      FROM player_data
      WHERE user_id = ?
    `,
    args: [userId],
  });

  const row = result.rows[0];
  if (!row) return null;

  return {
    progressMap: safeParseJson<Record<string, unknown>>(row.progress_json, {}),
    activityLog: safeParseJson<Record<string, number>>(row.activity_json, {}),
    lastSession: safeParseJson<Record<string, unknown> | null>(row.last_session_json, null),
    preferences: safeParseJson<PlayerPreferences>(row.preferences_json, {
      theme: 'dark',
      boardTheme: 'sage',
      muted: false,
      preferredSide: 'white',
    }),
    updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

export async function savePlayerData(userId: string, data: PlayerDataPayload): Promise<string> {
  const client = getDbClient();
  if (!client) {
    throw new Error('Turso database is not configured.');
  }
  await ensureSchema();

  const now = new Date().toISOString();
  await client.execute({
    sql: `
      INSERT INTO player_data (user_id, progress_json, activity_json, last_session_json, preferences_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        progress_json = excluded.progress_json,
        activity_json = excluded.activity_json,
        last_session_json = excluded.last_session_json,
        preferences_json = excluded.preferences_json,
        updated_at = excluded.updated_at
    `,
    args: [
      userId,
      JSON.stringify(data.progressMap ?? {}),
      JSON.stringify(data.activityLog ?? {}),
      data.lastSession ? JSON.stringify(data.lastSession) : null,
      JSON.stringify(data.preferences ?? {}),
      now,
    ],
  });

  return now;
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
