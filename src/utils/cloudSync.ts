import type { LineProgress, Side } from '../types/chess';
import type { BoardTheme, LastSession } from './storage';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  picture?: string;
}

export interface AuthStatus {
  configured: boolean;
  dbConfigured: boolean;
  user: AuthUser | null;
}

export interface PlayerPreferences {
  theme: 'light' | 'dark';
  boardTheme: BoardTheme;
  muted: boolean;
  preferredSide: Side;
}

export interface CloudPlayerData {
  progressMap: Record<string, LineProgress>;
  activityLog: Record<string, number>;
  lastSession: LastSession | null;
  preferences: PlayerPreferences;
  updatedAt?: string;
}

export type SyncState = 'idle' | 'syncing' | 'synced' | 'error';

export async function fetchAuthStatus(): Promise<AuthStatus> {
  const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (!res.ok) {
    return { configured: false, dbConfigured: false, user: null };
  }
  return (await res.json()) as AuthStatus;
}

export async function logoutUser(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
  });
}

export async function fetchPlayerData(): Promise<CloudPlayerData | null> {
  const res = await fetch('/api/player-data', { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`Failed to fetch player data (${res.status})`);
  }
  const json = (await res.json()) as { data: CloudPlayerData | null };
  return json.data ?? null;
}

export async function pushPlayerData(data: CloudPlayerData): Promise<void> {
  const res = await fetch('/api/player-data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(`Failed to save player data (${res.status})`);
  }
}

/** Merge local browser progress with cloud Turso data without losing either side's history */
export function mergePlayerData(
  local: CloudPlayerData,
  remote: CloudPlayerData | null
): CloudPlayerData {
  if (!remote) return local;

  const mergedProgress: Record<string, LineProgress> = { ...remote.progressMap };
  for (const [lineId, loc] of Object.entries(local.progressMap)) {
    const rem = mergedProgress[lineId];
    if (!rem) {
      mergedProgress[lineId] = loc;
      continue;
    }
    const locTime = Date.parse(loc.lastPracticedAt || '') || 0;
    const remTime = Date.parse(rem.lastPracticedAt || '') || 0;
    if (loc.attempts > rem.attempts || (loc.attempts === rem.attempts && locTime > remTime)) {
      mergedProgress[lineId] = loc;
    }
  }

  const mergedActivity: Record<string, number> = { ...remote.activityLog };
  for (const [dateKey, count] of Object.entries(local.activityLog)) {
    mergedActivity[dateKey] = Math.max(mergedActivity[dateKey] ?? 0, count);
  }

  let mergedSession = remote.lastSession ?? local.lastSession;
  if (local.lastSession && remote.lastSession) {
    const locTime = Date.parse(local.lastSession.updatedAt || '') || 0;
    const remTime = Date.parse(remote.lastSession.updatedAt || '') || 0;
    mergedSession = locTime >= remTime ? local.lastSession : remote.lastSession;
  }

  return {
    progressMap: mergedProgress,
    activityLog: mergedActivity,
    lastSession: mergedSession,
    preferences: remote.preferences ?? local.preferences,
  };
}
