import React, { useMemo, useState } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import {
  buildResolutionStats,
  computeResolutionMinutes,
  formatMinutesLabel,
  formatRelativeTime,
} from '../../utils/analytics'
import { formatDateTime } from '../../utils/format'
import type { EscalationItem } from '../../types'
import { StatusBadge } from '../StatusBadge'

interface CallbacksTabProps {
  escalations: EscalationItem[]
  filteredEscalations: EscalationItem[]
  openEscCount: number
  escSearch: string
  onEscSearchChange: (val: string) => void
  escStatusFilter: 'all' | 'open' | 'resolved'
  onEscStatusFilterChange: (val: 'all' | 'open' | 'resolved') => void
  resolutionNotes: Record<number, string>
  onResolutionNoteChange: (id: number, note: string) => void
  resolvingEscId: number | null
  onResolveEscalation: (id: number) => void
}

export const CallbacksTab: React.FC<CallbacksTabProps> = ({
  escalations,
  filteredEscalations,
  openEscCount,
  escSearch,
  onEscSearchChange,
  escStatusFilter,
  onEscStatusFilterChange,
  resolutionNotes,
  onResolutionNoteChange,
  resolvingEscId,
  onResolveEscalation,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({})

  const stats = useMemo(
    () => buildResolutionStats(escalations),
    [escalations]
  )

  // Open items sort first cleanly
  const sortedRows = useMemo(() => {
    return [...filteredEscalations].sort((a, b) => {
      const aOpen = a.status.toLowerCase() !== 'resolved' ? 0 : 1
      const bOpen = b.status.toLowerCase() !== 'resolved' ? 0 : 1
      if (aOpen !== bOpen) return aOpen - bOpen
      return (b.id ?? 0) - (a.id ?? 0)
    })
  }, [filteredEscalations])

  const toggleRow = (id: number) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div className="space-y-4">
      {/* Summary Line + Sliding Segmented Control + Full-width Search */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">
            <span className="font-medium text-ink">{escalations.length}</span> total ·{' '}
            <span className="font-medium text-ink">{openEscCount}</span> open
            {stats.medianMinutes !== null
              ? ` · median resolution ${formatMinutesLabel(stats.medianMinutes)}`
              : ''}
          </p>

          {/* Sliding segmented filter */}
          <div className="relative inline-grid grid-cols-3 rounded-[6px] border border-line bg-surface p-0.5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc(33.333%-2px)] rounded-[4px] bg-tint transition-transform duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform:
                  escStatusFilter === 'all'
                    ? 'translateX(0%)'
                    : escStatusFilter === 'open'
                      ? 'translateX(100%)'
                      : 'translateX(200%)',
              }}
            />
            {(['all', 'open', 'resolved'] as const).map((statusKey) => (
              <button
                key={statusKey}
                type="button"
                onClick={() => onEscStatusFilterChange(statusKey)}
                className={`relative z-10 rounded-[4px] px-3 py-1 text-xs font-medium capitalize transition-colors duration-150 ${
                  escStatusFilter === statusKey
                    ? 'text-brand'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {statusKey}
              </button>
            ))}
          </div>
        </div>

        {/* Full-width Search */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-icon"
              strokeWidth={1.5}
            />
            <input
              type="text"
              value={escSearch}
              onChange={(e) => onEscSearchChange(e.target.value)}
              placeholder="Search by patient name, reason, status, or note..."
              className="clinical-input pl-9"
            />
          </div>
          {(escSearch || escStatusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                onEscSearchChange('')
                onEscStatusFilterChange('all')
              }}
              className="btn-danger-hover !px-3 !py-2 text-xs"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-[10px] border border-line bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface text-[11px] font-medium uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Patient
                </th>
                <th scope="col" className="px-4 py-3">
                  Reason
                </th>
                <th scope="col" className="px-4 py-3">
                  Risk
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Opened
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Time to resolve
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sortedRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-xs text-muted"
                  >
                    {escalations.length === 0
                      ? 'No callback requests found.'
                      : 'No callback requests match your current search or status filter.'}
                  </td>
                </tr>
              ) : (
                sortedRows.map((esc, idx) => {
                  const isResolved = esc.status.toLowerCase() === 'resolved'
                  const isHighRisk =
                    (esc.risk_level || '').toLowerCase() === 'high'
                  const isOpen = Boolean(expandedIds[esc.id])
                  const resolveMin = computeResolutionMinutes(
                    esc.created_at,
                    esc.resolved_at
                  )

                  return (
                    <React.Fragment key={esc.id}>
                      <tr
                        onClick={() => toggleRow(esc.id)}
                        className={`cursor-pointer transition-colors duration-150 hover:bg-tint ${
                          idx < 10 ? 'animate-row-in' : ''
                        } ${isHighRisk ? 'border-l-brick' : ''}`}
                        style={
                          idx < 10
                            ? ({ '--row-delay': `${idx * 20}ms` } as React.CSSProperties)
                            : undefined
                        }
                      >
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-center gap-2">
                            <ChevronDown
                              className={`h-3.5 w-3.5 shrink-0 text-muted-icon transition-transform duration-150 ${
                                isOpen ? 'rotate-180' : ''
                              }`}
                              strokeWidth={1.5}
                            />
                            <div>
                              <div className="font-medium text-ink">
                                {esc.patient_name || `Request #${esc.id}`}
                              </div>
                              {esc.mrn && (
                                <div className="font-mono text-xs text-muted">
                                  {esc.mrn}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="max-w-xs px-4 py-3.5 align-top text-xs text-muted">
                          <span className="line-clamp-1">{esc.reason}</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 align-top">
                          <StatusBadge
                            label={esc.risk_level || 'Medium'}
                            variant={
                              isHighRisk
                                ? 'red'
                                : (esc.risk_level || '').toLowerCase() === 'low'
                                  ? 'slate'
                                  : 'amber'
                            }
                          />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 align-top">
                          <StatusBadge
                            label={esc.status}
                            variant={isResolved ? 'emerald' : 'amber'}
                          />
                        </td>
                        <td
                          className="whitespace-nowrap px-4 py-3.5 align-top text-xs text-muted"
                          title={formatDateTime(esc.created_at)}
                        >
                          {formatRelativeTime(esc.created_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right align-top text-xs font-medium text-ink tabular-nums">
                          {isResolved ? formatMinutesLabel(resolveMin) : '—'}
                        </td>
                      </tr>

                      {/* Smooth inline expandable drawer row */}
                      <tr>
                        <td colSpan={6} className="p-0">
                          <div
                            className={`collapsible-grid ${
                              isOpen ? 'is-open border-t border-line bg-tint-soft' : ''
                            }`}
                          >
                            <div className="collapsible-inner">
                              <div className="space-y-3 px-6 py-4">
                                <div>
                                  <div className="text-xs font-medium text-muted">
                                    Full reason
                                  </div>
                                  <p className="mt-1 text-sm text-ink">
                                    {esc.reason}
                                  </p>
                                </div>

                                {isResolved ? (
                                  <div className="border-l-2 border-accent pl-3">
                                    <div className="text-xs font-medium text-muted">
                                      Resolution
                                    </div>
                                    <p className="mt-0.5 text-sm text-ink">
                                      {esc.resolution_note || 'Resolved'}
                                    </p>
                                  </div>
                                ) : (
                                  <div
                                    className="space-y-2 pt-1"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <label className="clinical-label">
                                      Resolution note
                                    </label>
                                    <textarea
                                      rows={2}
                                      value={resolutionNotes[esc.id] || ''}
                                      onChange={(e) =>
                                        onResolutionNoteChange(esc.id, e.target.value)
                                      }
                                      placeholder="Enter clinical or callback resolution note..."
                                      className="clinical-input bg-surface"
                                    />
                                    <div className="flex justify-end">
                                      <button
                                        type="button"
                                        disabled={resolvingEscId === esc.id}
                                        onClick={() => onResolveEscalation(esc.id)}
                                        className="btn-primary !px-3.5 !py-1.5 text-xs"
                                      >
                                        {resolvingEscId === esc.id
                                          ? 'Saving...'
                                          : 'Resolve'}
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    </React.Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
