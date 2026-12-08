import React from 'react'

type BadgeVariant = 'emerald' | 'blue' | 'amber' | 'red' | 'slate'

const DOT_CLASSES: Record<BadgeVariant, string> = {
  emerald: 'bg-surface/85',
  blue: 'status-dot-blue',
  amber: 'status-dot-amber',
  red: 'bg-surface/85',
  slate: 'status-dot-slate',
}

export function inferStatusVariant(status: string): BadgeVariant {
  const s = status.toLowerCase()
  if (s.includes('inactive') || s.includes('archived')) {
    return 'slate'
  }
  if (
    s.includes('reject') ||
    s.includes('fail') ||
    s.includes('declin') ||
    s.includes('cancel') ||
    s.includes('emergency') ||
    s.includes('high-risk') ||
    s.includes('allerg') ||
    s.includes('no-show') ||
    s.includes('no show') ||
    s.includes('deactiv') ||
    s.includes('escalat')
  ) {
    return 'red'
  }
  if (
    s.includes('validat') ||
    s.includes('pars') ||
    s.includes('embed') ||
    s.includes('check') ||
    s.includes('scheduled') ||
    s.includes('booked')
  ) {
    return 'blue'
  }
  if (
    s.includes('confirm') ||
    s.includes('verified') ||
    s.includes('indexed') ||
    s.includes('approved') ||
    s.includes('complete') ||
    s.includes('resolved') ||
    s === 'active'
  ) {
    return 'emerald'
  }
  if (
    s.includes('consult') ||
    s.includes('late') ||
    s.includes('standby') ||
    s.includes('callback') ||
    s.includes('pending') ||
    s.includes('awaiting') ||
    s.includes('open') ||
    s.includes('upload')
  ) {
    return 'amber'
  }
  return 'slate'
}

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  emerald: 'border-status-success bg-status-success text-surface',
  blue: 'border-line bg-tint text-brand',
  amber: 'border-status-warning-border bg-status-warning-bg text-status-warning',
  red: 'border-status-danger bg-status-danger text-surface',
  slate: 'border-line bg-surface text-muted',
}

interface StatusBadgeProps {
  label: string
  variant?: BadgeVariant
  showDot?: boolean
  className?: string
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  variant,
  showDot = true,
  className = '',
}) => {
  const resolved = variant ?? inferStatusVariant(label)
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors duration-200 ease-out ${BADGE_CLASSES[resolved]} ${className}`}
    >
      {showDot && (
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-200 ease-out ${DOT_CLASSES[resolved]}`}
        />
      )}
      {label}
    </span>
  )
}
