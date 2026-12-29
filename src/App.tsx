import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CURATED_OPENINGS, getAllCuratedLines, getLineById, getOpeningById, libraryEntryToCourse, loadOpeningLibrary } from './data/openings';
import { buildDrillQueue, buildHashRoute, parseHashRoute } from './chess/trainer';
import { getDueLines, recordLineResult } from './chess/sm2';
import { computeUserStats } from './chess/stats';
import {
  fetchAuthStatus,
  fetchPlayerData,
  logoutUser,
  mergePlayerData,
  pushPlayerData,
  type AuthUser,
  type SyncState,
} from './utils/cloudSync';
import {
  loadActivityLog,
  loadBoardTheme,
  loadLastSession,
  loadMuted,
  loadPreferredSide,
  loadProgressMap,
  loadTheme,
  recordActivityToday,
  saveActivityLog,
  saveBoardTheme,
  saveLastSession,
  saveMuted,
  savePreferredSide,
  saveProgressMap,
  saveTheme,
  type BoardTheme,
  type LastSession,
} from './utils/storage';
import type { AppRoute, LibraryEntry, LineProgress, OpeningCourse, Side, TrainingMode } from './types/chess';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { OpeningView } from './components/OpeningView';
import { TrainerView } from './components/TrainerView';
import { ReviewView } from './components/ReviewView';
import { LibraryView } from './components/LibraryView';

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash));
  const [side, setSide] = useState<Side>(() => loadPreferredSide());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [boardTheme, setBoardTheme] = useState<BoardTheme>(() => loadBoardTheme());
  const [muted, setMuted] = useState<boolean>(() => loadMuted());
  const [progressMap, setProgressMap] = useState<Record<string, LineProgress>>(() => loadProgressMap());
  const [activityLog, setActivityLog] = useState<Record<string, number>>(() => loadActivityLog());
  const [lastSession, setLastSession] = useState<LastSession | null>(() => loadLastSession());
  const [customCourses, setCustomCourses] = useState<Record<string, OpeningCourse>>({});
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [dbConfigured, setDbConfigured] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('idle');
  const cloudHydratedRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);

  // Sync theme attribute on <html>
  useEffect(() => {
    saveTheme(theme);
  }, [theme]);

  // Check Google Auth session & hydrate player data from Turso on mount
  useEffect(() => {
    let cancelled = false;
    if (window.location.search.includes('authError=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    }

    fetchAuthStatus()
      .then(async (status) => {
        if (cancelled) return;
        setAuthConfigured(status.configured);
        setDbConfigured(status.dbConfigured);
        setUser(status.user);

        if (status.user && status.dbConfigured) {
          setSyncState('syncing');
          try {
            const remote = await fetchPlayerData();
            if (cancelled) return;
            const localSnapshot = {
              progressMap: loadProgressMap(),
              activityLog: loadActivityLog(),
              lastSession: loadLastSession(),
              preferences: {
                theme: loadTheme(),
                boardTheme: loadBoardTheme(),
                muted: loadMuted(),
                preferredSide: loadPreferredSide(),
              },
            };
            const merged = mergePlayerData(localSnapshot, remote);
            setProgressMap(merged.progressMap);
            saveProgressMap(merged.progressMap);
            setActivityLog(merged.activityLog);
            saveActivityLog(merged.activityLog);
            if (merged.lastSession) {
              setLastSession(merged.lastSession);
              saveLastSession(merged.lastSession);
            }
            if (merged.preferences) {
              setTheme(merged.preferences.theme);
              setBoardTheme(merged.preferences.boardTheme);
              saveBoardTheme(merged.preferences.boardTheme);
              setMuted(merged.preferences.muted);
              saveMuted(merged.preferences.muted);
              setSide(merged.preferences.preferredSide);
              savePreferredSide(merged.preferences.preferredSide);
            }
            await pushPlayerData(merged);
            if (!cancelled) {
              cloudHydratedRef.current = true;
              setSyncState('synced');
            }
          } catch {
            if (!cancelled) {
              cloudHydratedRef.current = true;
              setSyncState('error');
            }
          }
        }
      })
      .catch(() => {
        // Offline / server unavailable: local-only mode continues seamlessly
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Debounce-sync player data to Turso whenever state changes while signed in
  useEffect(() => {
    if (!user || !dbConfigured || !cloudHydratedRef.current) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    setSyncState('syncing');
    syncTimerRef.current = window.setTimeout(() => {
      pushPlayerData({
        progressMap,
        activityLog,
        lastSession,
        preferences: {
          theme,
          boardTheme,
          muted,
          preferredSide: side,
        },
      })
        .then(() => setSyncState('synced'))
        .catch(() => setSyncState('error'));
    }, 450);

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [activityLog, boardTheme, dbConfigured, lastSession, muted, progressMap, side, theme, user]);

  const handleSignOut = useCallback(async () => {
    await logoutUser().catch(() => undefined);
    cloudHydratedRef.current = false;
    setUser(null);
    setSyncState('idle');
  }, []);

  // Listen to browser hash changes (shareable links, back/forward)
  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // If user opens a shared URL pointing to a library opening, hydrate it lazily
  useEffect(() => {
    if (route.view !== 'train' && route.view !== 'opening') return;
    if (!route.openingId.startsWith('lib-')) return;
    if (customCourses[route.openingId]) return;

    const entryId = route.openingId.replace(/^lib-/, '');
    loadOpeningLibrary()
      .then((entries) => {
        const found = entries.find((e) => e.id === entryId);
        if (found) {
          const course = libraryEntryToCourse(found);
          setCustomCourses((prev) => ({ ...prev, [course.id]: course }));
        }
      })
      .catch(() => {
        // Ignore; fallback UI handles missing opening
      });
  }, [route, customCourses]);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    const nextHash = buildHashRoute(next);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

    if (next.view === 'train' && !next.openingId.startsWith('lib-')) {
      const session: LastSession = {
        openingId: next.openingId,
        lineId: next.lineId,
        mode: next.mode,
        updatedAt: new Date().toISOString(),
      };
      setLastSession(session);
      saveLastSession(session);
    }
  }, []);

  const handleSideChange = (nextSide: Side) => {
    setSide(nextSide);
    savePreferredSide(nextSide);
  };

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleToggleBoardTheme = () => {
    setBoardTheme((prev) => {
      const next: BoardTheme = prev === 'sage' ? 'classic' : 'sage';
      saveBoardTheme(next);
      return next;
    });
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      saveMuted(!prev);
      return !prev;
    });
  };

  const handleCompleteLine = useCallback(
    (lineId: string, openingId: string, mistakesInRun: number): LineProgress => {
      const existing = progressMap[lineId];
      const updated = recordLineResult(existing, lineId, openingId, mistakesInRun);
      setProgressMap((prev) => {
        const next = { ...prev, [lineId]: updated };
        saveProgressMap(next);
        return next;
      });
      setActivityLog((prev) => recordActivityToday(prev));
      return updated;
    },
    [progressMap]
  );

  const handleTrainLibraryEntry = useCallback(
    (entry: LibraryEntry) => {
      const course = libraryEntryToCourse(entry);
      setCustomCourses((prev) => ({ ...prev, [course.id]: course }));
      navigate({
        view: 'train',
        openingId: course.id,
        lineId: course.lines[0].id,
        mode: 'learn',
      });
    },
    [navigate]
  );

  const allCuratedLines = useMemo(() => getAllCuratedLines(), []);
  const dueCount = useMemo(
    () => getDueLines(allCuratedLines, progressMap).length,
    [allCuratedLines, progressMap]
  );

  const userStats = useMemo(
    () => computeUserStats(CURATED_OPENINGS, progressMap, activityLog),
    [progressMap, activityLog]
  );

  // Resolve current opening / line for OpeningView & TrainerView
  const activeOpening =
    route.view === 'opening' || route.view === 'train'
      ? getOpeningById(route.openingId) ?? customCourses[route.openingId]
      : undefined;

  const activeLine =
    route.view === 'train' && activeOpening
      ? activeOpening.lines.find((l) => l.id === route.lineId) ?? activeOpening.lines[0]
      : undefined;

  const handleNextLine = useCallback(() => {
    if (route.view !== 'train' || !activeOpening || !activeLine) {
      navigate({ view: 'home' });
      return;
    }

    if (route.source === 'review') {
      const due = getDueLines(allCuratedLines, progressMap);
      const nextDue = due.find((d) => d.line.id !== activeLine.id);
      if (nextDue) {
        navigate({
          view: 'train',
          openingId: nextDue.line.openingId,
          lineId: nextDue.line.id,
          mode: nextDue.status === 'weak' ? 'learn' : 'practice',
          source: 'review',
        });
        return;
      }
      navigate({ view: 'review' });
      return;
    }

    if (route.mode === 'drill') {
      const queue = buildDrillQueue(activeOpening.lines, progressMap);
      const idx = queue.findIndex((l) => l.id === activeLine.id);
      const next = queue[(idx + 1) % queue.length];
      if (next) {
        navigate({
          view: 'train',
          openingId: activeOpening.id,
          lineId: next.id,
          mode: 'drill',
        });
        return;
      }
    }

    // Standard cycling through the opening's lines
    const idx = activeOpening.lines.findIndex((l) => l.id === activeLine.id);
    if (activeOpening.lines.length > 1) {
      const nextLine = activeOpening.lines[(idx + 1) % activeOpening.lines.length];
      navigate({
        view: 'train',
        openingId: activeOpening.id,
        lineId: nextLine.id,
        mode: route.mode,
      });
      return;
    }

    // If single-line library entry, return to library
    if (activeOpening.id.startsWith('lib-')) {
      navigate({ view: 'library' });
      return;
    }

    // Otherwise cycle to next curated opening on the same side
    const sameSide = CURATED_OPENINGS.filter((o) => o.side === activeOpening.side);
    const oIdx = sameSide.findIndex((o) => o.id === activeOpening.id);
    const nextOpening = sameSide[(oIdx + 1) % sameSide.length];
    if (nextOpening) {
      navigate({
        view: 'train',
        openingId: nextOpening.id,
        lineId: nextOpening.lines[0].id,
        mode: route.mode,
      });
    }
  }, [activeLine, activeOpening, allCuratedLines, navigate, progressMap, route]);

  const handleTrainerSelectLine = useCallback(
    (lineId: string, mode?: TrainingMode) => {
      if (route.view !== 'train' || !activeOpening) return;
      navigate({
        view: 'train',
        openingId: activeOpening.id,
        lineId,
        mode: mode ?? route.mode,
        source: route.source,
      });
    },
    [activeOpening, navigate, route]
  );

  // Ensure valid resume reference if needed
  const safeLastSession = lastSession && getLineById(lastSession.openingId, lastSession.lineId) ? lastSession : null;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--text-primary)]">
      <Header
        route={route}
        dueCount={dueCount}
        streakDays={userStats.currentStreakDays}
        theme={theme}
        muted={muted}
        user={user}
        authConfigured={authConfigured}
        syncState={syncState}
        onNavigate={navigate}
        onToggleTheme={handleToggleTheme}
        onToggleMute={handleToggleMute}
        onSignOut={handleSignOut}
      />

      <div className="flex-1">
        {route.view === 'home' && (
          <HomeView
            side={side}
            onSideChange={handleSideChange}
            progressMap={progressMap}
            stats={userStats}
            lastSession={safeLastSession}
            dueCount={dueCount}
            theme={theme}
            boardTheme={boardTheme}
            onNavigate={navigate}
          />
        )}

        {route.view === 'library' && (
          <LibraryView
            initialQuery={route.query}
            initialEcoGroup={route.ecoGroup}
            theme={theme}
            boardTheme={boardTheme}
            onTrainLibraryEntry={handleTrainLibraryEntry}
          />
        )}

        {route.view === 'review' && (
          <ReviewView progressMap={progressMap} stats={userStats} onNavigate={navigate} />
        )}

        {route.view === 'opening' && activeOpening && (
          <OpeningView
            opening={activeOpening}
            initialLineId={route.lineId}
            initialTab={route.tab}
            progressMap={progressMap}
            theme={theme}
            boardTheme={boardTheme}
            muted={muted}
            onToggleBoardTheme={handleToggleBoardTheme}
            onNavigate={navigate}
          />
        )}

        {route.view === 'opening' && !activeOpening && (
          <main className="mx-auto max-w-xl px-4 py-16 text-center">
            <h1 className="font-display text-2xl font-semibold">Opening not found</h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              That link may be outdated or point to an opening we could not load.
            </p>
            <button
              type="button"
              onClick={() => navigate({ view: 'home' })}
              className="mt-5 inline-flex h-10 items-center rounded-xl bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] cursor-pointer"
            >
              Back to openings
            </button>
          </main>
        )}

        {route.view === 'train' && activeOpening && activeLine && (
          <TrainerView
            opening={activeOpening}
            line={activeLine}
            mode={route.mode}
            source={route.source}
            progressMap={progressMap}
            theme={theme}
            boardTheme={boardTheme}
            muted={muted}
            onToggleBoardTheme={handleToggleBoardTheme}
            onCompleteLine={handleCompleteLine}
            onNextLine={handleNextLine}
            onSelectLine={handleTrainerSelectLine}
            onNavigate={navigate}
          />
        )}

        {route.view === 'train' && (!activeOpening || !activeLine) && (
          <main className="mx-auto max-w-xl px-4 py-16 text-center">
            {route.openingId.startsWith('lib-') ? (
              <>
                <h1 className="font-display text-2xl font-semibold">Loading opening line…</h1>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Fetching this variation from the opening library.
                </p>
              </>
            ) : (
              <>
                <h1 className="font-display text-2xl font-semibold">Training line not found</h1>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  That link may be outdated or point to an opening line we could not load.
                </p>
                <button
                  type="button"
                  onClick={() => navigate({ view: 'home' })}
                  className="mt-5 inline-flex h-10 items-center rounded-lg bg-[var(--accent-solid)] px-5 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-solid-hover)] cursor-pointer"
                >
                  Back to openings
                </button>
              </>
            )}
          </main>
        )}
      </div>

      <footer className="border-t border-[var(--border-subtle)] py-5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-[var(--text-muted)] sm:flex-row sm:px-6">
          <span>OpeningMap · Progress saved locally in your browser</span>
          <span>
            Opening names &amp; moves from Lichess chess-openings (CC0)
          </span>
        </div>
      </footer>
    </div>
  );
}
