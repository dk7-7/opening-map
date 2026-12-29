import { BookOpen, Compass, Flame, LogOut, Moon, RotateCw, Sun, Volume2, VolumeX } from 'lucide-react';
import type { AppRoute } from '../types/chess';
import type { AuthUser, SyncState } from '../utils/cloudSync';

interface HeaderProps {
  route: AppRoute;
  dueCount: number;
  streakDays: number;
  theme: 'light' | 'dark';
  muted: boolean;
  user: AuthUser | null;
  authConfigured: boolean;
  syncState: SyncState;
  onNavigate: (route: AppRoute) => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
  onSignOut: () => void;
}

/** Custom minimalist geometric chess knight logo mark */
function KnightLogo() {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="h-6 w-6 shrink-0 sm:h-[26px] sm:w-[26px]"
    >
      <rect
        x="1"
        y="1"
        width="26"
        height="26"
        rx="7"
        fill="var(--surface-elevated)"
        stroke="var(--border-subtle)"
        strokeWidth="1.25"
      />
      <path
        d="M9.5 21.5h9v-1.75c0-.6-.45-1.1-1.05-1.18l-1.55-.2c-.65-.08-1.08-.7-.92-1.34.48-1.92 1.72-4.08 2.02-5.78.22-1.25-.2-2.6-1.08-3.42-.68-.63-1.58-1.02-2.56-1.08l-.36-1.25c-.08-.28-.42-.38-.64-.18L11.2 6.5c-1.15.65-2.25 1.88-2.92 3.15l-.72 1.38c-.18.35-.05.78.3.96l1.36.68c.36.18.8.06 1.01-.28l.62-.98c.38-.6 1.25-.45 1.43.23.22.84-.22 2.2-1.35 3.65-1.08 1.38-1.43 2.72-1.43 4.06V21.5Z"
        fill="var(--accent)"
      />
    </svg>
  );
}

export function Header({
  route,
  dueCount,
  streakDays,
  theme,
  muted,
  user,
  authConfigured,
  syncState,
  onNavigate,
  onToggleTheme,
  onToggleMute,
  onSignOut,
}: HeaderProps) {
  const isReview =
    route.view === 'review' || (route.view === 'train' && route.source === 'review');
  const isLibrary =
    route.view === 'library' ||
    ((route.view === 'opening' || route.view === 'train') && route.openingId.startsWith('lib-'));
  const isHome = !isLibrary && !isReview;

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--canvas)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-1.5 px-2.5 sm:h-15 sm:gap-8 sm:px-6">
        {/* Zone 1: Minimalist knight logo + editorial wordmark */}
        <button
          type="button"
          onClick={() => onNavigate({ view: 'home' })}
          className="group inline-flex items-center gap-1.5 font-display text-[13px] font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-lg sm:gap-2.5 sm:text-[19px]"
        >
          <KnightLogo />
          <span className="max-[379px]:hidden">
            Opening<span className="italic font-medium text-[var(--accent)]">Map</span>
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav aria-label="Main navigation" className="flex min-w-0 items-center gap-0.5 text-[11.5px] font-medium sm:gap-2 sm:text-[13.5px]">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'home' })}
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-2 py-1 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:px-3 sm:py-1.5 ${
              isHome
                ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]/60 hover:text-[var(--text-primary)]'
            }`}
          >
            <Compass className={`hidden h-3.5 w-3.5 sm:block ${isHome ? 'text-[var(--accent)]' : 'opacity-70'}`} aria-hidden="true" />
            <span>Openings</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ view: 'library' })}
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-2 py-1 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:px-3 sm:py-1.5 ${
              isLibrary
                ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]/60 hover:text-[var(--text-primary)]'
            }`}
          >
            <BookOpen className={`hidden h-3.5 w-3.5 sm:block ${isLibrary ? 'text-[var(--accent)]' : 'opacity-70'}`} aria-hidden="true" />
            <span>Library</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ view: 'review' })}
            className={`relative inline-flex items-center gap-1 rounded-lg px-2 py-1 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:gap-1.5 sm:px-3 sm:py-1.5 ${
              isReview
                ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]/60 hover:text-[var(--text-primary)]'
            }`}
          >
            <RotateCw className={`hidden h-3.5 w-3.5 sm:block ${isReview ? 'text-[var(--accent)]' : 'opacity-70'}`} aria-hidden="true" />
            <span>Review</span>
            {dueCount > 0 && (
              <span className="inline-flex h-4 min-w-[1.1rem] items-center justify-center rounded-full bg-[var(--accent-soft)] px-1 font-mono text-[10px] font-semibold tabular-nums text-[var(--accent)]">
                {dueCount}
              </span>
            )}
          </button>
        </nav>

        {/* Zone 3: Real streak (only when > 0) + Sound, Theme & Account controls */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          {streakDays > 0 && (
            <div
              className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-[var(--gold)]"
              title={`${streakDays}-day training streak`}
            >
              <Flame className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{streakDays}d</span>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:h-9 sm:w-9"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] sm:h-9 sm:w-9"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <div className="ml-0.5 flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] py-0.5 pl-1 pr-1 sm:ml-1 sm:gap-1.5 sm:pl-1.5 sm:pr-2">
              {user.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 rounded-full object-cover sm:h-6 sm:w-6"
                />
              ) : (
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[11px] font-semibold text-[var(--accent)] sm:h-6 sm:w-6">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span
                className="hidden max-w-[96px] truncate text-xs font-medium text-[var(--text-primary)] md:inline"
                title={syncState === 'synced' ? `${user.email} · Synced to Turso` : user.email}
              >
                {user.name.split(' ')[0]}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : authConfigured ? (
            <a
              href="/api/auth/google"
              className="ml-0.5 inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 sm:ml-1 sm:h-8 sm:px-2.5 sm:text-xs"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
                <path fill="#4285F4" d="M23.52 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.59-5.15 3.59-8.65Z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.28v3.1A12 12 0 0 0 12 24Z"/>
                <path fill="#FBBC05" d="M5.28 14.29a7.21 7.21 0 0 1 0-4.58v-3.1H1.28a12 12 0 0 0 0 10.78l4-3.1Z"/>
                <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1C6.23 6.86 8.88 4.75 12 4.75Z"/>
              </svg>
              <span className="hidden sm:inline">Sign in</span>
            </a>
          ) : null}
        </div>
      </div>
    </header>
  );
}
