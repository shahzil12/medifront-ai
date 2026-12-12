import React, { useState } from 'react'
import { Check, Copy, Search, X } from 'lucide-react'
import { humanizeAction } from '../../utils/analytics'
import { formatDateTime, truncateHash } from '../../utils/format'
import { SelectMenu } from '../SelectMenu'
import type { AuditLogEntry } from '../../types'

interface AuditTabProps {
  auditLogs: AuditLogEntry[]
  filteredAuditLogs: AuditLogEntry[]
  auditRoles: string[]
  auditActions: string[]
  auditResources: string[]
  auditSearch: string
  onAuditSearchChange: (val: string) => void
  auditRoleFilter: string
  onAuditRoleFilterChange: (val: string) => void
  auditActionFilter: string
  onAuditActionFilterChange: (val: string) => void
  auditResourceFilter: string
  onAuditResourceFilterChange: (val: string) => void
  hasActiveAuditFilters: boolean
  onResetFilters: () => void
}

export const AuditTab: React.FC<AuditTabProps> = ({
  auditLogs,
  filteredAuditLogs,
  auditRoles,
  auditActions,
  auditResources,
  auditSearch,
  onAuditSearchChange,
  auditRoleFilter,
  onAuditRoleFilterChange,
  auditActionFilter,
  onAuditActionFilterChange,
  auditResourceFilter,
  onAuditResourceFilterChange,
  hasActiveAuditFilters,
  onResetFilters,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const handleCopyHash = (key: string, hash: string) => {
    if (!hash) return
    navigator.clipboard?.writeText(hash).catch(() => {})
    setCopiedKey(key)
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev))
    }, 1500)
  }

  return (
    <div className="space-y-4">
      {/* Single-row Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-icon"
            strokeWidth={1.5}
          />
          <input
            type="text"
            value={auditSearch}
            onChange={(e) => onAuditSearchChange(e.target.value)}
            placeholder="Search actor, action, resource, or details..."
            className="clinical-input pl-9 text-xs"
          />
        </div>

        <SelectMenu
          value={auditRoleFilter}
          onChange={(e) => onAuditRoleFilterChange(e.target.value)}
          aria-label="Filter audit logs by role"
          className="clinical-input !w-auto text-xs"
        >
          <option value="all">All roles</option>
          {auditRoles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </SelectMenu>

        <SelectMenu
          value={auditActionFilter}
          onChange={(e) => onAuditActionFilterChange(e.target.value)}
          aria-label="Filter audit logs by action"
          className="clinical-input !w-auto text-xs"
        >
          <option value="all">All actions</option>
          {auditActions.map((act) => (
            <option key={act} value={act}>
              {humanizeAction(act)}
            </option>
          ))}
        </SelectMenu>

        <SelectMenu
          value={auditResourceFilter}
          onChange={(e) => onAuditResourceFilterChange(e.target.value)}
          aria-label="Filter audit logs by resource"
          className="clinical-input !w-auto text-xs"
        >
          <option value="all">All resources</option>
          {auditResources.map((res) => (
            <option key={res} value={res}>
              {res}
            </option>
          ))}
        </SelectMenu>

        {hasActiveAuditFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="btn-secondary !px-3 !py-2 text-xs"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            Reset
          </button>
        )}

        <span className="ml-auto text-xs text-muted tabular-nums">
          {hasActiveAuditFilters
            ? `${filteredAuditLogs.length} of ${auditLogs.length} entries`
            : `${auditLogs.length} entries`}
        </span>
      </div>

      {/* Dense Table with Sticky Header */}
      <div className="overflow-hidden rounded-[10px] border border-line bg-surface">
        <div className="max-h-[640px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-line bg-surface text-[11px] font-medium uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Timestamp
                </th>
                <th scope="col" className="px-4 py-3">
                  Actor
                </th>
                <th scope="col" className="px-4 py-3">
                  Role
                </th>
                <th scope="col" className="px-4 py-3">
                  Action
                </th>
                <th scope="col" className="px-4 py-3">
                  Resource
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Hash
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted">
                    {auditLogs.length === 0
                      ? 'No audit log entries available.'
                      : 'No audit log entries match your search or selected filters.'}
                  </td>
                </tr>
              ) : (
                filteredAuditLogs.map((log, idx) => {
                  const key = `${log.id ?? idx}-${log.entry_hash}`
                  const isCopied = copiedKey === key
                  return (
                    <tr
                      key={key}
                      className={`transition-colors duration-150 hover:bg-tint ${
                        idx < 10 ? 'animate-row-in' : ''
                      }`}
                      style={
                        idx < 10
                          ? ({ '--row-delay': `${idx * 20}ms` } as React.CSSProperties)
                          : undefined
                      }
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-muted">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">
                        {log.actor}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 capitalize text-muted">
                        {log.role}
                      </td>
                      <td className="px-4 py-3 font-medium text-brand">
                        {humanizeAction(log.action, log.resource)}
                      </td>
                      <td className="px-4 py-3 font-sans text-xs font-medium text-ink">
                        {log.resource}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleCopyHash(key, log.entry_hash)}
                          aria-label={`Copy full hash ${log.entry_hash}`}
                          title={log.entry_hash}
                          className="inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2.5 py-1 font-sans text-xs font-medium text-ink tabular-nums transition-colors hover:border-accent hover:text-brand"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3 w-3 text-brand" strokeWidth={1.5} />
                              <span className="font-sans text-brand">Copied</span>
                            </>
                          ) : (
                            <>
                              <span>{truncateHash(log.entry_hash, 12)}</span>
                              <Copy className="h-3 w-3 text-muted-icon" strokeWidth={1.5} />
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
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
