import React, { useState } from 'react'
import type { ActivityDayPoint, RangeDays } from '../../../utils/analytics'

interface ActivityLineChartProps {
  buckets: ActivityDayPoint[]
  totalEvents: number
  takeaway: string
  rangeDays: RangeDays
  onRangeChange: (days: RangeDays) => void
}

export const ActivityLineChart: React.FC<ActivityLineChartProps> = ({
  buckets,
  totalEvents,
  takeaway,
  rangeDays,
  onRangeChange,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const hasData = totalEvents > 0
  const maxVal = Math.max(1, ...buckets.map((b) => b.count))

  const W = 400
  const H = 180
  const padL = 28
  const padR = 14
  const padT = 16
  const padB = 26
  const chartW = W - padL - padR
  const chartH = H - padT - padB

  const points = buckets.map((b, i) => {
    const x =
      buckets.length <= 1
        ? padL + chartW / 2
        : padL + (i / (buckets.length - 1)) * chartW
    const y = padT + chartH - (b.count / maxVal) * chartH
    return { x, y, ...b }
  })

  const polylinePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ')

  const ticks = [0, Math.ceil(maxVal / 2), maxVal]
  const uniqueTicks = Array.from(new Set(ticks))
  const labelStep = rangeDays === 7 ? 1 : rangeDays === 14 ? 3 : 6
  const hovered = activeIndex !== null ? points[activeIndex] : null

  return (
    <div className="rounded-[10px] border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Activity over time
          </h3>
          <p className="mt-0.5 text-xs text-muted">{takeaway}</p>
        </div>

        <div
          role="group"
          aria-label="Activity events date range"
          className="inline-flex rounded-[6px] border border-line bg-surface p-0.5"
        >
          {([7, 14, 30] as RangeDays[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onRangeChange(d)}
              className={`rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                rangeDays === d
                  ? 'bg-tint text-brand'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex min-h-[22px] items-center justify-between text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-[2px] w-3 bg-brand" />
          Audit events / day
        </span>
        {hovered && (
          <span className="rounded-[6px] border border-line bg-surface px-2 py-0.5 text-xs text-ink tabular-nums">
            {hovered.label}: {hovered.count} events
          </span>
        )}
      </div>

      {!hasData ? (
        <div
          role="img"
          aria-label={`Activity events over the last ${rangeDays} days: no events recorded.`}
          className="mt-4 flex h-[156px] flex-col justify-end pb-4"
        >
          <p className="mb-3 text-center text-xs text-muted">
            No audit activity in the selected {rangeDays}-day window.
          </p>
          <div className="h-[1px] w-full bg-line" />
        </div>
      ) : (
        <div key={rangeDays} className="animate-tab-enter mt-3">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-[180px] w-full overflow-visible"
            role="img"
            aria-label={`Line chart showing ${totalEvents} audit events across the last ${rangeDays} days.`}
          >
            {uniqueTicks.map((t) => {
              const y = padT + chartH - (t / maxVal) * chartH
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={W - padR}
                    y1={y}
                    y2={y}
                    stroke="var(--line)"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 6}
                    y={y + 4}
                    textAnchor="end"
                    fill="var(--muted)"
                    fontSize="11"
                  >
                    {t}
                  </text>
                </g>
              )
            })}

            {/* Single crisp line, no area fill */}
            <path
              d={polylinePath}
              fill="none"
              stroke="var(--brand)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="animate-chart-line"
            />

            {points.map((pt, i) => {
              const isSelected = activeIndex === i
              const showLabel = i % labelStep === 0 || i === points.length - 1
              return (
                <g
                  key={pt.key}
                  tabIndex={0}
                  aria-label={`${pt.label}: ${pt.count} events`}
                  onMouseEnter={() => setActiveIndex(i)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onFocus={() => setActiveIndex(i)}
                  onBlur={() => setActiveIndex(null)}
                  className="cursor-pointer focus:outline-none"
                >
                  <circle cx={pt.x} cy={pt.y} r="9" fill="transparent" />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 4 : pt.count > 0 ? 2.5 : 1.5}
                    fill={isSelected ? 'var(--brand)' : pt.count > 0 ? 'var(--brand)' : 'var(--muted-icon)'}
                    stroke="var(--surface)"
                    strokeWidth="1.5"
                  />
                  {showLabel && (
                    <text
                      x={pt.x}
                      y={H - 6}
                      textAnchor="middle"
                      fill="var(--muted)"
                      fontSize="11"
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
        </div>
      )}
    </div>
  )
}
