import React, { useState } from 'react'
import type { RiskBucket } from '../../../utils/analytics'

interface RiskLevelBarsProps {
  buckets: RiskBucket[]
  total: number
}

export const RiskLevelBars: React.FC<RiskLevelBarsProps> = ({
  buckets,
  total,
}) => {
  const [hovered, setHovered] = useState<string | null>(null)
  const maxVal = Math.max(1, ...buckets.map((b) => b.count))

  return (
    <div className="rounded-[10px] border border-line bg-surface p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Callbacks by risk level
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              {total === 0
                ? 'No callback escalations logged'
                : `${total} total callback escalation${total === 1 ? '' : 's'}`}
            </p>
          </div>
          {hovered && (
            <span className="rounded-[6px] border border-line bg-surface px-2 py-0.5 text-xs text-ink tabular-nums">
              {hovered}
            </span>
          )}
        </div>

        {total === 0 ? (
          <div
            role="img"
            aria-label="Callbacks by risk level: no callback requests recorded."
            className="mt-8 pb-2"
          >
            <p className="mb-2 text-xs text-muted">No callbacks recorded yet.</p>
            <div className="h-[1px] w-full bg-line" />
          </div>
        ) : (
          <div
            role="img"
            aria-label={`Callbacks by risk level: ${buckets.map((b) => `${b.label} ${b.count}`).join(', ')}.`}
            className="mt-5 space-y-3"
          >
            {buckets.map((bucket) => {
              const pct = (bucket.count / maxVal) * 100
              const barColor =
                bucket.tone === 'brick'
                  ? 'status-dot-red'
                  : bucket.tone === 'amber'
                    ? 'bg-accent'
                    : 'bg-muted-icon'
              return (
                <div
                  key={bucket.label}
                  tabIndex={0}
                  aria-label={`${bucket.label} risk: ${bucket.count}`}
                  onMouseEnter={() =>
                    setHovered(`${bucket.label}: ${bucket.count}`)
                  }
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(`${bucket.label}: ${bucket.count}`)}
                  onBlur={() => setHovered(null)}
                  className="space-y-1 rounded-[4px] focus:outline-none"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted">{bucket.label} risk</span>
                    <span className="font-medium text-ink tabular-nums">
                      {bucket.count}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-[2px] bg-tint-soft">
                    {bucket.count > 0 && (
                      <div
                        style={{ width: `${pct}%` }}
                        className={`animate-chart-bar h-full rounded-[2px] ${barColor}`}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
