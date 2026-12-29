import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { ExplorerStats } from '../types/chess';

interface ExplorerStatsProps {
  fen: string;
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function formatTotal(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

/** Displays cached Lichess Opening Explorer win/draw/loss bars from /api/explorer */
export function ExplorerStatsBar({ fen }: ExplorerStatsProps) {
  const [stats, setStats] = useState<ExplorerStats | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/explorer?fen=${encodeURIComponent(fen)}`)
      .then((res) => (res.ok ? res.json() : { available: false, reason: 'Offline' }))
      .then((data: ExplorerStats) => {
        if (!cancelled) {
          setStats(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStats({ available: false, reason: 'Statistics unavailable', white: 0, draws: 0, black: 0, moves: [] });
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fen]);

  if (loading) {
    return (
      <div className="py-3 text-xs text-[var(--text-muted)]">Loading opening statistics…</div>
    );
  }

  if (!stats || !stats.available) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-muted)]/60 px-3 py-2.5 text-xs text-[var(--text-muted)]">
        <BarChart3 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          {stats?.reason ?? 'Optional live statistics are not configured. Set LICHESS_TOKEN on the server to display win/draw/loss bars.'}
        </span>
      </div>
    );
  }

  const total = stats.white + stats.draws + stats.black;
  if (total === 0) {
    return (
      <p className="py-2 text-xs text-[var(--text-muted)]">No master or database games recorded for this exact position.</p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
        <span className="font-medium text-[var(--text-primary)]">Position results</span>
        <span className="font-mono tabular-nums text-[var(--text-muted)]">{formatTotal(total)} games</span>
      </div>

      {/* Overall Win / Draw / Loss stacked bar */}
      <div className="flex h-3 w-full overflow-hidden rounded-md border border-[var(--border-subtle)]" role="img" aria-label={`White ${pct(stats.white, total)}%, Draw ${pct(stats.draws, total)}%, Black ${pct(stats.black, total)}%`}>
        <div className="bg-[#F4F3EE]" style={{ width: `${pct(stats.white, total)}%` }} />
        <div className="bg-[#9CA3AF]" style={{ width: `${pct(stats.draws, total)}%` }} />
        <div className="bg-[#23272F]" style={{ width: `${pct(stats.black, total)}%` }} />
      </div>

      <div className="flex items-center justify-between font-mono text-xs tabular-nums text-[var(--text-secondary)]">
        <span>White {pct(stats.white, total)}%</span>
        <span>Draw {pct(stats.draws, total)}%</span>
        <span>Black {pct(stats.black, total)}%</span>
      </div>

      {stats.moves.length > 0 && (
        <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] pt-1">
          {stats.moves.slice(0, 5).map((m) => {
            const mt = m.white + m.draws + m.black;
            return (
              <div key={m.uci} className="grid grid-cols-[3.5rem_4.2rem_1fr] items-center gap-3 py-1.5 text-xs">
                <span className="font-mono font-semibold text-[var(--text-primary)]">{m.san}</span>
                <span className="font-mono tabular-nums text-[var(--text-muted)]">{formatTotal(mt)}</span>
                <div className="flex h-2 w-full overflow-hidden rounded-sm border border-[var(--border-subtle)]">
                  <div className="bg-[#F4F3EE]" style={{ width: `${pct(m.white, mt)}%` }} />
                  <div className="bg-[#9CA3AF]" style={{ width: `${pct(m.draws, mt)}%` }} />
                  <div className="bg-[#23272F]" style={{ width: `${pct(m.black, mt)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
