import React, { useState } from 'react'
import {
  formatMinutesLabel,
  type ResolutionStatsSummary,
} from '../../../utils/analytics'

interface ResolutionTimePanelProps {
  stats: ResolutionStatsSummary
}

export const ResolutionTimePanel: React.FC<ResolutionTimePanelProps> = ({
  stats,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const points = stats.recentPoints
  const maxMin = Math.max(1, ...points.map((p) => p.minutes))
  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null

  return (
    <div className="rounded-[10px] border border-line bg-surface p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Resolution time
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              {stats.resolvedCount === 0
                ? 'No resolved callbacks yet'
                : `Last ${points.length} resolved callback${points.length === 1 ? '' : 's'}`}
            </p>
          </div>
          {hovered && (
            <span className="rounded-[6px] border border-line bg-surface px-2 py-0.5 text-xs text-ink tabular-nums">
              {hovered.patient}: {hovered.label}
            </span>
          )}
        </div>

        {stats.resolvedCount === 0 ? (
          <div
            role="img"
            aria-label="Resolution time: no resolved callbacks yet."
            className="mt-8 pb-2"
          >
            <p className="mb-2 text-xs text-muted">No resolved callbacks yet.</p>
            <div className="h-[1px] w-full bg-line" />
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 divide-x divide-line">
              <div className="pr-3">
                <div className="text-xs text-muted">Median</div>
                <div className="mt-0.5 text-2xl font-semibold text-ink tabular-nums">
                  {formatMinutesLabel(stats.medianMinutes)}
                </div>
              </div>
              <div className="pl-3">
                <div className="text-xs text-muted">Slowest</div>
                <div className="mt-0.5 text-2xl font-semibold text-ink tabular-nums">
                  {formatMinutesLabel(stats.slowestMinutes)}
                </div>
              </div>
            </div>

            {/* Tiny dot-plot of last 10 resolved callbacks */}
            <svg
              viewBox="0 0 240 46"
              className="h-[46px] w-full overflow-visible"
              role="img"
              aria-label={`Dot plot of last ${points.length} callback resolution times. Median ${formatMinutesLabel(stats.medianMinutes)}, slowest ${formatMinutesLabel(stats.slowestMinutes)}.`}
            >
              <line
                x1="8"
                x2="232"
                y1="38"
                y2="38"
                stroke="var(--line)"
                strokeWidth="1"
              />
              {points.map((pt, idx) => {
                const x =
                  points.length <= 1
                    ? 120
                    : 14 + (idx / (points.length - 1)) * 212
                const y = 34 - (pt.minutes / maxMin) * 26
                const isSelected = hoveredIdx === idx
                return (
                  <g
                    key={pt.id}
                    tabIndex={0}
                    aria-label={`${pt.patient}: ${pt.label}`}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx(null)}
                    className="cursor-pointer focus:outline-none"
                  >
                    <circle cx={x} cy={y} r="9" fill="transparent" />
                    <line
                      x1={x}
                      x2={x}
                      y1="38"
                      y2={y}
                      stroke="var(--line)"
                      strokeWidth="1"
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r={isSelected ? 4.5 : 3.5}
                      fill={isSelected ? 'var(--brand)' : 'var(--accent)'}
                    />
                  </g>
                )
              })}
            </svg>
          </div>
        )}
      </div>
    </div>
  )
}
