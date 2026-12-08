import React, { useState } from 'react'
import type { KnowledgeHealthSummary } from '../../../utils/analytics'

interface KnowledgeHealthBarProps {
  summary: KnowledgeHealthSummary
}

export const KnowledgeHealthBar: React.FC<KnowledgeHealthBarProps> = ({
  summary,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const segments = [
    {
      key: 'indexed',
      label: 'Indexed',
      count: summary.indexed,
      colorClass: 'bg-brand',
      dotClass: 'status-dot-emerald',
    },
    {
      key: 'processing',
      label: 'Processing',
      count: summary.processing,
      colorClass: 'bg-accent',
      dotClass: 'status-dot-blue',
    },
    {
      key: 'problem',
      label: 'Failed / Rejected',
      count: summary.problem,
      colorClass: 'status-dot-red',
      dotClass: 'status-dot-red',
    },
    {
      key: 'archived',
      label: 'Archived',
      count: summary.archived,
      colorClass: 'bg-muted-icon',
      dotClass: 'status-dot-slate',
    },
  ].filter((s) => s.count > 0)

  const total = summary.totalDocs

  return (
    <div className="rounded-[10px] border border-line bg-surface p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Knowledge base health
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              {summary.totalChunks} indexed chunks across {total} document{total === 1 ? '' : 's'}
            </p>
          </div>
          {hoveredKey && (
            <span className="rounded-[6px] border border-line bg-surface px-2 py-0.5 text-xs text-ink tabular-nums">
              {segments.find((s) => s.key === hoveredKey)?.label}:{' '}
              {segments.find((s) => s.key === hoveredKey)?.count}
            </span>
          )}
        </div>

        {total === 0 ? (
          <div
            role="img"
            aria-label="Knowledge base health: no documents uploaded."
            className="mt-8 pb-2"
          >
            <p className="mb-2 text-xs text-muted">No documents uploaded yet.</p>
            <div className="h-[1px] w-full bg-line" />
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Single horizontal stacked bar (no donut) */}
            <div
              role="img"
              aria-label={`Knowledge base documents: ${summary.indexed} indexed, ${summary.processing} processing, ${summary.problem} failed or rejected, ${summary.archived} archived.`}
              className="flex h-4 w-full gap-0.5 overflow-hidden rounded-[2px] bg-tint-soft"
            >
              {segments.map((seg) => {
                const pct = (seg.count / total) * 100
                return (
                  <div
                    key={seg.key}
                    tabIndex={0}
                    aria-label={`${seg.label}: ${seg.count} documents`}
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(seg.key)}
                    onBlur={() => setHoveredKey(null)}
                    style={{ width: `${pct}%` }}
                    className={`animate-chart-bar h-full rounded-[2px] transition-opacity duration-150 focus:outline-none ${seg.colorClass} ${
                      hoveredKey && hoveredKey !== seg.key ? 'opacity-65' : 'opacity-100'
                    }`}
                  />
                )
              })}
            </div>

            {/* Direct count labels */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              {[
                { label: 'Indexed', count: summary.indexed, dotClass: 'bg-brand' },
                { label: 'Processing', count: summary.processing, dotClass: 'bg-accent' },
                { label: 'Failed / Rejected', count: summary.problem, dotClass: 'status-dot-red' },
                { label: 'Archived', count: summary.archived, dotClass: 'bg-muted-icon' },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted">
                    <span className={`h-2 w-2 rounded-full ${item.dotClass}`} />
                    {item.label}
                  </span>
                  <span className="font-medium text-ink tabular-nums">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
