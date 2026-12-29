import type { LineProgress, Side, TrainingMode } from '../types/chess';

const PROGRESS_KEY = 'openingmap:progress:v1';
const LAST_SESSION_KEY = 'openingmap:lastSession:v1';
const THEME_KEY = 'openingmap:theme';
const BOARD_THEME_KEY = 'openingmap:boardTheme';
const MUTE_KEY = 'openingmap:muted';
const SIDE_KEY = 'openingmap:homeSide';
const ACTIVITY_KEY = 'openingmap:activity:v1';

export type BoardTheme = 'sage' | 'classic';

export interface LastSession {
  openingId: string;
  lineId: string;
  mode: TrainingMode;
  updatedAt: string;
}

export interface BoardPalette {
  light: string;
  dark: string;
  coordLight: string;
  coordDark: string;
}

/** Board colors for the default sage academy theme and classic wood theme */
export function getBoardPalette(boardTheme: BoardTheme, appTheme: 'light' | 'dark'): BoardPalette {
  if (boardTheme === 'classic') {
    return appTheme === 'dark'
      ? { light: '#D8D1C2', dark: '#6E6254', coordLight: '#5C5144', coordDark: '#D8D1C2' }
      : { light: '#EFECE3', dark: '#8D7F6E', coordLight: '#6B5E50', coordDark: '#EFECE3' };
  }
  return {
    light: '#E6EBD8',
    dark: '#6F8F72',
    coordLight: '#49634C',
    coordDark: '#E6EBD8',
  };
}

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function loadProgressMap(): Record<string, LineProgress> {
  return safeRead<Record<string, LineProgress>>(PROGRESS_KEY, {});
}

export function saveProgressMap(map: Record<string, LineProgress>): void {
  safeWrite(PROGRESS_KEY, map);
}

export function loadLastSession(): LastSession | null {
  return safeRead<LastSession | null>(LAST_SESSION_KEY, null);
}

export function saveLastSession(session: LastSession): void {
  safeWrite(LAST_SESSION_KEY, session);
}

/** Local-date keyed map (YYYY-MM-DD -> completed runs) for real streak & heatmap */
export function loadActivityLog(): Record<string, number> {
  return safeRead<Record<string, number>>(ACTIVITY_KEY, {});
}

export function saveActivityLog(log: Record<string, number>): void {
  safeWrite(ACTIVITY_KEY, log);
}

export function recordActivityToday(log: Record<string, number>, now: Date = new Date()): Record<string, number> {
  const key = toLocalDateKey(now);
  const next = { ...log, [key]: (log[key] ?? 0) + 1 };
  safeWrite(ACTIVITY_KEY, next);
  return next;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // fallback
  }
  return 'dark';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
}

export function loadBoardTheme(): BoardTheme {
  try {
    const stored = localStorage.getItem(BOARD_THEME_KEY);
    if (stored === 'sage' || stored === 'classic') return stored;
  } catch {
    // ignore
  }
  return 'sage';
}

export function saveBoardTheme(boardTheme: BoardTheme): void {
  try {
    localStorage.setItem(BOARD_THEME_KEY, boardTheme);
  } catch {
    // ignore
  }
}

export function loadMuted(): boolean {
  return safeRead<boolean>(MUTE_KEY, false);
}

export function saveMuted(muted: boolean): void {
  safeWrite(MUTE_KEY, muted);
}

export function loadPreferredSide(): Side {
  try {
    const stored = localStorage.getItem(SIDE_KEY);
    if (stored === 'black' || stored === 'white') return stored;
  } catch {
    // ignore
  }
  return 'white';
}

export function savePreferredSide(side: Side): void {
  try {
    localStorage.setItem(SIDE_KEY, side);
  } catch {
    // ignore
  }
}
