import React, { useState } from 'react'
import type { CallbackDayPoint, RangeDays } from '../../../utils/analytics'

interface CallbacksTrendChartProps {
  buckets: CallbackDayPoint[]
  totalOpened: number
  totalResolved: number
  takeaway: string
  rangeDays: RangeDays
  onRangeChange: (days: RangeDays) => void
}

export const CallbacksTrendChart: React.FC<CallbacksTrendChartProps> = ({
  buckets,
  totalOpened,
  totalResolved,
  takeaway,
  rangeDays,
  onRangeChange,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const hasData = totalOpened > 0 || totalResolved > 0
  const maxVal = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.opened, b.resolved))
  )

  const W = 560
  const H = 180
  const padL = 28
  const padR = 12
  const padT = 14
  const padB = 26
  const chartW = W - padL - padR
  const chartH = H - padT - padB

  const groupW = chartW / Math.max(buckets.length, 1)
  const barW = Math.min(10, Math.max(3, groupW * 0.34))
  const ticks = [0, Math.ceil(maxVal / 2), maxVal]
  const uniqueTicks = Array.from(new Set(ticks))

  const labelStep = rangeDays === 7 ? 1 : rangeDays === 14 ? 2 : 5
  const hovered = activeIndex !== null ? buckets[activeIndex] : null

  return (
    <div className="rounded-[10px] border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">
            Callback requests over time
          </h3>
          <p className="mt-0.5 text-xs text-muted">{takeaway}</p>
        </div>

        {/* 7d / 14d / 30d Segmented Control */}
        <div
          role="group"
          aria-label="Callback requests date range"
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

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-brand" />
            Opened ({totalOpened})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px] bg-accent" />
            Resolved ({totalResolved})
          </span>
        </div>
        {hovered && (
          <span className="rounded-[6px] border border-line bg-surface px-2 py-0.5 text-xs text-ink tabular-nums">
            {hovered.label}: {hovered.opened} opened · {hovered.resolved} resolved
          </span>
        )}
      </div>

      {!hasData ? (
        <div
          role="img"
          aria-label={`Callback requests over the last ${rangeDays} days: no requests recorded.`}
          className="mt-4 flex h-[156px] flex-col justify-end pb-4"
        >
          <p className="mb-3 text-center text-xs text-muted">
            No callback requests in the selected {rangeDays}-day window.
          </p>
          <div className="h-[1px] w-full bg-line" />
        </div>
      ) : (
        <div key={rangeDays} className="animate-tab-enter relative mt-3">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-[180px] w-full overflow-visible"
            role="img"
            aria-label={`Grouped bar chart showing ${totalOpened} opened and ${totalResolved} resolved callback requests over the last ${rangeDays} days.`}
          >
            {/* Horizontal 1px gridlines only */}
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

            {buckets.map((b, i) => {
              const cx = padL + i * groupW + groupW / 2
              const hOpen = (b.opened / maxVal) * chartH
              const hRes = (b.resolved / maxVal) * chartH
              const isSelected = activeIndex === i
              const showLabel = i % labelStep === 0 || i === buckets.length - 1

              return (
                <g
                  key={b.key}
                  tabIndex={0}
                  aria-label={`${b.label}: ${b.opened} opened, ${b.resolved} resolved`}
                  onMouseEnter={() => setActiveIndex(i)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onFocus={() => setActiveIndex(i)}
                  onBlur={() => setActiveIndex(null)}
                  className="cursor-pointer focus:outline-none"
                >
                  <rect
                    x={cx - groupW / 2}
                    y={padT}
                    width={groupW}
                    height={chartH}
                    fill={isSelected ? 'var(--tint)' : 'transparent'}
                    opacity={isSelected ? 0.65 : 0}
                    rx="2"
                  />
                  {b.opened > 0 && (
                    <rect
                      x={cx - barW - 1}
                      y={padT + chartH - hOpen}
                      width={barW}
                      height={hOpen}
                      rx="2"
                      fill="var(--brand)"
                      className="animate-chart-bar-v"
                      style={
                        {
                          '--bar-delay': `${Math.min(i, 12) * 20}ms`,
                        } as React.CSSProperties
                      }
                    />
                  )}
                  {b.resolved > 0 && (
                    <rect
                      x={cx + 1}
                      y={padT + chartH - hRes}
                      width={barW}
                      height={hRes}
                      rx="2"
                      fill="var(--accent)"
                      className="animate-chart-bar-v"
                      style={
                        {
                          '--bar-delay': `${Math.min(i, 12) * 20 + 20}ms`,
                        } as React.CSSProperties
                      }
                    />
                  )}
                  {showLabel && (
                    <text
                      x={cx}
                      y={H - 6}
                      textAnchor="middle"
                      fill="var(--muted)"
                      fontSize="11"
                    >
                      {b.label}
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
