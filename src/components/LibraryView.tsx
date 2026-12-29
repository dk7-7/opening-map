import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Play, Search, X } from 'lucide-react';
import {
  loadOpeningFamilies,
  loadOpeningLibrary,
  matchesFamilySearch,
  matchesLibrarySearch,
} from '../data/openings';
import { formatMoveSequence } from '../chess/trainer';
import type { LibraryEntry, OpeningFamily } from '../types/chess';
import type { BoardTheme } from '../utils/storage';
import { MiniBoard } from './MiniBoard';

interface LibraryViewProps {
  initialQuery?: string;
  initialEcoGroup?: string;
  theme: 'light' | 'dark';
  boardTheme: BoardTheme;
  onTrainLibraryEntry: (entry: LibraryEntry) => void;
}

const ECO_GROUPS = [
  { id: 'ALL', label: 'All (A–E)' },
  { id: 'A', label: 'A · Flank' },
  { id: 'B', label: 'B · Semi-Open' },
  { id: 'C', label: 'C · Open' },
  { id: 'D', label: 'D · Closed' },
  { id: 'E', label: 'E · Indian' },
] as const;

type BranchFilter = 'ALL' | 'MAIN' | 'Accepted' | 'Declined';

const PAGE_SIZE = 40;
const FAMILY_PREVIEW_LIMIT = 20;

export function LibraryView({
  initialQuery = '',
  initialEcoGroup = 'ALL',
  theme,
  boardTheme,
  onTrainLibraryEntry,
}: LibraryViewProps) {
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [families, setFamilies] = useState<OpeningFamily[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [ecoGroup, setEcoGroup] = useState(initialEcoGroup || 'ALL');
  const [sideFilter, setSideFilter] = useState<'all' | 'white' | 'black'>('all');
  const [expandedFamily, setExpandedFamily] = useState<string | null>(null);
  const [branchFilter, setBranchFilter] = useState<BranchFilter>('ALL');
  const [familyLineLimits, setFamilyLineLimits] = useState<Record<string, number>>({});
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([loadOpeningLibrary(), loadOpeningFamilies()])
      .then(([libraryData, familyData]) => {
        if (!cancelled) {
          setEntries(libraryData);
          setFamilies(familyData);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Could not load the opening database. Please refresh to try again.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Index entries by parentOpening once for instant accordion expansion
  const entriesByParent = useMemo(() => {
    const map = new Map<string, LibraryEntry[]>();
    for (const item of entries) {
      const parent = item.parentOpening ?? item.opening;
      const list = map.get(parent);
      if (list) list.push(item);
      else map.set(parent, [item]);
    }
    return map;
  }, [entries]);

  // Representative board position for each family thumbnail
  const familyPreviewFen = useMemo(() => {
    const map = new Map<string, string>();
    for (const [parent, list] of entriesByParent.entries()) {
      // Prefer a short main entry or first entry with a clean opening position
      const pick = list.find((e) => !e.branch && e.ply >= 4) ?? list.find((e) => e.ply >= 4) ?? list[0];
      if (pick?.epd) {
        map.set(parent, `${pick.epd} 0 1`);
      }
    }
    return map;
  }, [entriesByParent]);

  const trimmedQuery = query.trim();
  const isFamilyMode = !trimmedQuery;

  const filteredFamilies = useMemo(() => {
    return families.filter((fam) => {
      if (sideFilter !== 'all' && fam.side !== sideFilter) return false;
      if (ecoGroup !== 'ALL') {
        const range = fam.ecoRange ?? fam.eco;
        const startsInGroup = fam.eco.startsWith(ecoGroup) || range.includes(ecoGroup);
        if (!startsInGroup) return false;
      }
      if (!trimmedQuery) return true;
      return matchesFamilySearch(fam, trimmedQuery);
    });
  }, [families, sideFilter, ecoGroup, trimmedQuery]);

  const filteredEntries = useMemo(() => {
    return entries.filter((item) => {
      if (sideFilter !== 'all' && item.side !== sideFilter) return false;
      if (ecoGroup !== 'ALL' && !item.eco.startsWith(ecoGroup)) return false;
      if (!trimmedQuery) return true;
      return matchesLibrarySearch(item, trimmedQuery);
    });
  }, [entries, sideFilter, ecoGroup, trimmedQuery]);

  const visibleFamilies = filteredFamilies.slice(0, visibleCount);
  const visibleEntries = filteredEntries.slice(0, visibleCount);

  const handleToggleFamily = (familyName: string) => {
    if (expandedFamily === familyName) {
      setExpandedFamily(null);
    } else {
      setExpandedFamily(familyName);
      setBranchFilter('ALL');
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6 sm:pt-7">
      <div className="mb-5">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Opening Library
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
          {!loading && entries.length > 0
            ? `Browse ${entries.length.toLocaleString()} named lines grouped into ${families.length.toLocaleString()} opening families from the public-domain Lichess database (ECO A00–E99).`
            : 'Browse named opening families and variations from the public-domain Lichess database (ECO A00–E99).'}
        </p>
      </div>

      {/* Sticky search & ECO filter toolbar on desktop */}
      <div className="atelier-card mb-5 space-y-3 rounded-xl bg-[var(--surface)]/92 p-3 backdrop-blur-md md:sticky md:top-16 md:z-20 sm:p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <label htmlFor="library-search" className="sr-only">
            Search all named openings
          </label>
          <input
            id="library-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="Search by opening name, alias (Petroff, Jobava London), ECO code, or moves…"
            className="h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--canvas)]/80 pl-10 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setVisibleCount(PAGE_SIZE);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ECO_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setEcoGroup(g.id);
                setVisibleCount(PAGE_SIZE);
              }}
              className={`h-8 rounded-lg border px-3 text-xs font-medium whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                ecoGroup === g.id
                  ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-elevated)]/60 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {g.label}
            </button>
          ))}
          <div
            role="group"
            aria-label="Filter by side"
            className="inline-flex h-8 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)]/60 p-0.5"
          >
            {(['all', 'white', 'black'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sideFilter === s}
                onClick={() => {
                  setSideFilter(s);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`h-full rounded-md px-2.5 text-xs font-medium capitalize cursor-pointer ${
                  sideFilter === s
                    ? 'bg-[var(--surface)] text-[var(--accent)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          {!loading && (
            <span className="ml-auto font-mono text-xs tabular-nums text-[var(--text-muted)]">
              {isFamilyMode
                ? `${filteredFamilies.length.toLocaleString()} ${filteredFamilies.length === 1 ? 'family' : 'families'}`
                : `${filteredEntries.length.toLocaleString()} ${filteredEntries.length === 1 ? 'line' : 'lines'}`}
            </span>
          )}
        </div>
      </div>

      {/* Results list */}
      {loading ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] px-6 py-14 text-center text-sm text-[var(--text-muted)]">
          Loading opening database…
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-6 py-8 text-center text-sm text-[var(--danger)]">
          {error}
        </div>
      ) : isFamilyMode ? (
        filteredFamilies.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] px-6 py-14 text-center text-sm text-[var(--text-muted)]">
            No opening families match this filter.
          </div>
        ) : (
          <>
            <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] divide-y divide-[var(--border-subtle)]">
              {visibleFamilies.map((fam) => {
                const isOpen = expandedFamily === fam.opening;
                const hasAccDec = (fam.acceptedCount ?? 0) > 0 || (fam.declinedCount ?? 0) > 0;
                const previewFen = familyPreviewFen.get(fam.opening);
                const allFamilyLines = isOpen ? entriesByParent.get(fam.opening) ?? [] : [];
                const branchLines = isOpen
                  ? allFamilyLines.filter((item) => {
                      if (ecoGroup !== 'ALL' && !item.eco.startsWith(ecoGroup)) return false;
                      if (branchFilter === 'MAIN' && item.branch) return false;
                      if (branchFilter === 'Accepted' && item.branch !== 'Accepted') return false;
                      if (branchFilter === 'Declined' && item.branch !== 'Declined') return false;
                      return true;
                    })
                  : [];
                const limit = familyLineLimits[fam.opening] ?? FAMILY_PREVIEW_LIMIT;
                const shownLines = branchLines.slice(0, limit);

                return (
                  <div key={fam.opening} className={isOpen ? 'bg-[var(--surface-elevated)]/30' : ''}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => handleToggleFamily(fam.opening)}
                      className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left hover:bg-[var(--surface-elevated)]/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)] sm:px-5"
                    >
                      {previewFen ? (
                        <MiniBoard
                          fen={previewFen}
                          orientation={fam.side}
                          boardTheme={boardTheme}
                          appTheme={theme}
                          className="h-12 w-12 shrink-0 rounded-lg"
                        />
                      ) : (
                        <div className="h-12 w-12 shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)]" />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-xs font-semibold text-[var(--secondary)] tabular-nums">
                            {fam.ecoRange ?? fam.eco}
                          </span>
                          <span className="text-sm font-semibold text-[var(--text-primary)] sm:text-[15px]">
                            {fam.opening}
                          </span>
                          {fam.aliases && fam.aliases.length > 0 && (
                            <span className="text-xs text-[var(--text-muted)]">({fam.aliases[0]})</span>
                          )}
                        </div>
                        {hasAccDec && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
                            {(fam.mainCount ?? 0) > 0 && <span>{fam.mainCount} main</span>}
                            {(fam.acceptedCount ?? 0) > 0 && (
                              <>
                                {(fam.mainCount ?? 0) > 0 && <span aria-hidden="true">·</span>}
                                <span>{fam.acceptedCount} accepted</span>
                              </>
                            )}
                            {(fam.declinedCount ?? 0) > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{fam.declinedCount} declined</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                          {fam.count.toLocaleString()} {fam.count === 1 ? 'line' : 'lines'}
                        </span>
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                        )}
                      </div>
                    </button>

                    {/* Smooth CSS grid accordion expansion */}
                    <div className="accordion-content" data-open={isOpen ? 'true' : 'false'}>
                      <div className="accordion-inner">
                        {isOpen && (
                          <div className="border-t border-[var(--border-subtle)] bg-[var(--canvas)]/55 px-4 pb-4 pt-3 sm:px-5">
                            {hasAccDec && (
                              <div className="mb-3 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter branches">
                                {(
                                  [
                                    { id: 'ALL', label: `All (${fam.count})` },
                                    { id: 'MAIN', label: `Main (${fam.mainCount ?? 0})` },
                                    { id: 'Accepted', label: `Accepted (${fam.acceptedCount ?? 0})` },
                                    { id: 'Declined', label: `Declined (${fam.declinedCount ?? 0})` },
                                  ] as const
                                )
                                  .filter((tab) => tab.id === 'ALL' || !tab.label.endsWith('(0)'))
                                  .map((tab) => (
                                    <button
                                      key={tab.id}
                                      type="button"
                                      role="tab"
                                      aria-selected={branchFilter === tab.id}
                                      onClick={() => setBranchFilter(tab.id)}
                                      className={`h-7 rounded-lg border px-2.5 text-xs font-medium tabular-nums whitespace-nowrap cursor-pointer ${
                                        branchFilter === tab.id
                                          ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                                          : 'border-[var(--border-subtle)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      {tab.label}
                                    </button>
                                  ))}
                              </div>
                            )}

                            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)]">
                              {shownLines.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      <span className="font-mono text-xs font-medium text-[var(--secondary)] tabular-nums">
                                        {item.eco}
                                      </span>
                                      <span className="text-sm font-medium text-[var(--text-primary)]">
                                        {item.variation
                                          ? `${item.branch ? `${item.branch} · ` : ''}${item.variation}${item.subvariation ? `, ${item.subvariation}` : ''}`
                                          : item.opening}
                                      </span>
                                    </div>
                                    <div className="mt-0.5 truncate font-mono text-xs text-[var(--text-muted)]">
                                      {formatMoveSequence(item.moves)}
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => onTrainLibraryEntry(item)}
                                    className="inline-flex h-8 items-center justify-center gap-1.5 self-start rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer sm:self-auto"
                                  >
                                    <Play className="h-3 w-3" aria-hidden="true" />
                                    Train line
                                  </button>
                                </div>
                              ))}
                            </div>

                            {branchLines.length > limit && (
                              <div className="mt-3 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFamilyLineLimits((prev) => ({
                                      ...prev,
                                      [fam.opening]: (prev[fam.opening] ?? FAMILY_PREVIEW_LIMIT) + 30,
                                    }))
                                  }
                                  className="inline-flex h-8 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] cursor-pointer"
                                >
                                  Show more variations ({branchLines.length - limit} remaining)
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredFamilies.length > visibleCount && (
              <div className="mt-5 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="inline-flex h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
                >
                  Show more ({(filteredFamilies.length - visibleCount).toLocaleString()} remaining)
                </button>
              </div>
            )}
          </>
        )
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] px-6 py-14 text-center text-sm text-[var(--text-muted)]">
          No named openings match your search.
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] divide-y divide-[var(--border-subtle)]">
            {visibleEntries.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-2 px-4 py-3 hover:bg-[var(--surface-elevated)]/45 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono text-xs font-semibold text-[var(--secondary)] tabular-nums">
                      {item.eco}
                    </span>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {item.opening}
                    </span>
                    {item.variation && (
                      <>
                        <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                        <span className="text-sm text-[var(--text-secondary)]">
                          {item.variation}
                          {item.subvariation ? `, ${item.subvariation}` : ''}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-1 truncate font-mono text-xs text-[var(--text-muted)]">
                    {formatMoveSequence(item.moves)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onTrainLibraryEntry(item)}
                  className="inline-flex h-8 items-center justify-center gap-1.5 self-start rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer sm:self-auto"
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                  Train line
                </button>
              </div>
            ))}
          </div>

          {filteredEntries.length > visibleCount && (
            <div className="mt-5 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="inline-flex h-10 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
              >
                Show more ({(filteredEntries.length - visibleCount).toLocaleString()} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
