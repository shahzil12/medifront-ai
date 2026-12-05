import React from 'react'

type BadgeVariant = 'emerald' | 'blue' | 'amber' | 'red' | 'slate'

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  blue: 'bg-sky-50 text-sky-700 border-sky-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-rose-50 text-rose-700 border-rose-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
}

const DOT_CLASSES: Record<BadgeVariant, string> = {
  emerald: 'bg-emerald-500',
  blue: 'bg-sky-500',
  amber: 'bg-amber-500',
  red: 'bg-rose-500',
  slate: 'bg-slate-400',
}

export function inferStatusVariant(status: string): BadgeVariant {
  const s = status.toLowerCase()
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
  if (s.includes('check') || s.includes('scheduled') || s.includes('booked')) {
    return 'blue'
  }
  if (
    s.includes('consult') ||
    s.includes('late') ||
    s.includes('standby') ||
    s.includes('callback') ||
    s.includes('pending') ||
    s.includes('awaiting') ||
    s.includes('open')
  ) {
    return 'amber'
  }
  if (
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
  return 'slate'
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
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${VARIANT_CLASSES[resolved]} ${className}`}
    >
      {showDot && (
        <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[resolved]}`} />
      )}
      {label}
    </span>
  )
}
