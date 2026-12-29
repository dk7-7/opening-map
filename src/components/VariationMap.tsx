import { AlertTriangle, CheckCircle2, Circle, Clock, Play } from 'lucide-react';
import type { LineProgress, LineStatus, OpeningLine, VariationNode } from '../types/chess';
import { buildVariationTree, formatSingleMove } from '../chess/trainer';

interface VariationMapProps {
  lines: OpeningLine[];
  progressMap: Record<string, LineProgress>;
  activeLineId?: string;
  onSelectLine: (lineId: string) => void;
  onTrainLine?: (lineId: string) => void;
  compact?: boolean;
}

const STATUS_META: Record<LineStatus, { label: string; colorClass: string; Icon: typeof Circle }> = {
  learned: {
    label: 'Learned',
    colorClass: 'text-[var(--accent)]',
    Icon: CheckCircle2,
  },
  weak: {
    label: 'Weak',
    colorClass: 'text-[var(--gold)]',
    Icon: AlertTriangle,
  },
  due: {
    label: 'Due',
    colorClass: 'text-[var(--secondary)]',
    Icon: Clock,
  },
  new: {
    label: 'New',
    colorClass: 'text-[var(--text-muted)]',
    Icon: Circle,
  },
};

/** Collapse linear single-child chains into readable move ranges so the tree stays scannable */
interface CollapsedNode {
  id: string;
  moveRange: string;
  lineIds: string[];
  exactLineId?: string;
  status: LineStatus;
  children: CollapsedNode[];
}

function collapseTree(nodes: VariationNode[]): CollapsedNode[] {
  return nodes.map((node) => {
    const moveParts: string[] = [];
    let current: VariationNode = node;

    while (true) {
      if (current.moveSan) {
        moveParts.push(formatSingleMove(current.moveSan, current.ply - 1));
      }
      if (current.children.length === 1 && !current.exactLineId) {
        current = current.children[0];
      } else {
        break;
      }
    }

    return {
      id: current.id,
      moveRange: moveParts.join(' '),
      lineIds: current.lineIds,
      exactLineId: current.exactLineId,
      status: current.status,
      children: collapseTree(current.children),
    };
  });
}

function TreeBranch({
  node,
  lineById,
  activeLineId,
  depth,
  onSelectLine,
  onTrainLine,
  compact,
}: {
  node: CollapsedNode;
  lineById: Map<string, OpeningLine>;
  activeLineId?: string;
  depth: number;
  onSelectLine: (lineId: string) => void;
  onTrainLine?: (lineId: string) => void;
  compact?: boolean;
}) {
  const meta = STATUS_META[node.status];
  const Icon = meta.Icon;
  const exactLine = node.exactLineId ? lineById.get(node.exactLineId) : undefined;
  const targetLineId = node.exactLineId ?? node.lineIds[0];
  const isActive = Boolean(activeLineId && node.lineIds.includes(activeLineId) && (node.exactLineId === activeLineId || !node.exactLineId));

  return (
    <div className={depth > 0 ? 'ml-4 border-l border-[var(--border-subtle)] pl-3' : ''}>
      <div
        className={`group flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors ${
          exactLine && exactLine.id === activeLineId
            ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
            : isActive && !compact
              ? 'bg-[var(--surface-muted)]/60'
              : 'hover:bg-[var(--surface-muted)]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectLine(targetLineId)}
          className="flex min-w-0 flex-1 items-start gap-2 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded"
        >
          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.colorClass}`} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            {exactLine ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-medium text-[var(--text-primary)]">
                    {exactLine.name}
                  </span>
                  <span className={`shrink-0 text-xs font-medium ${meta.colorClass}`}>{meta.label}</span>
                </div>
                <div className="mt-0.5 truncate font-mono text-xs text-[var(--text-muted)]">
                  {node.moveRange}
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-mono text-xs font-medium text-[var(--text-secondary)]">
                  {node.moveRange}
                </span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="text-xs text-[var(--text-muted)] tabular-nums">
                  {node.lineIds.length} {node.lineIds.length === 1 ? 'line' : 'lines'}
                </span>
              </div>
            )}
          </div>
        </button>

        {exactLine && onTrainLine && (
          <button
            type="button"
            onClick={() => onTrainLine(exactLine.id)}
            aria-label={`Train ${exactLine.name}`}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <Play className="h-3 w-3" aria-hidden="true" />
            Train
          </button>
        )}
      </div>

      {node.children.length > 0 && (
        <div className="mt-1 space-y-1">
          {node.children.map((child) => (
            <TreeBranch
              key={child.id}
              node={child}
              lineById={lineById}
              activeLineId={activeLineId}
              depth={depth + 1}
              onSelectLine={onSelectLine}
              onTrainLine={onTrainLine}
              compact={compact}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Signature clickable Variation Map tree showing learned, weak, due, and new branches */
export function VariationMap({
  lines,
  progressMap,
  activeLineId,
  onSelectLine,
  onTrainLine,
  compact = false,
}: VariationMapProps) {
  const rawTree = buildVariationTree(lines, progressMap);
  const collapsed = collapseTree(rawTree);
  const lineById = new Map(lines.map((l) => [l.id, l]));

  if (collapsed.length === 0) {
    return (
      <p className="py-4 text-sm text-[var(--text-muted)]">No variations available for this opening yet.</p>
    );
  }

  return (
    <div className="space-y-1">
      {!compact && (
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            Learned
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-[var(--gold)]" aria-hidden="true" />
            Weak
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[var(--secondary)]" aria-hidden="true" />
            Due
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Circle className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            New
          </span>
        </div>
      )}

      <div className="space-y-1.5">
        {collapsed.map((node) => (
          <TreeBranch
            key={node.id}
            node={node}
            lineById={lineById}
            activeLineId={activeLineId}
            depth={0}
            onSelectLine={onSelectLine}
            onTrainLine={onTrainLine}
            compact={compact}
          />
        ))}
      </div>
    </div>
  );
}
