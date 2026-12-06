import React from 'react'

type BadgeVariant = 'emerald' | 'blue' | 'amber' | 'red' | 'slate'

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  emerald: 'bg-[#F2F6F4] text-[#0F3D2E] border-[#CBD8D1]',
  blue: 'bg-slate-50 text-slate-700 border-[#E2E8F0]',
  amber: 'bg-[#FAF8F2] text-[#7A5915] border-[#E7DEC8]',
  red: 'bg-[#FDF4F4] text-[#8B2635] border-[#EBD2D5]',
  slate: 'bg-slate-50 text-slate-600 border-[#E2E8F0]',
}

const DOT_CLASSES: Record<BadgeVariant, string> = {
  emerald: 'bg-[#0F3D2E]',
  blue: 'bg-slate-500',
  amber: 'bg-[#9A711D]',
  red: 'bg-[#9B2C3D]',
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
  showDot = false,
  className = '',
}) => {
  const resolved = variant ?? inferStatusVariant(label)
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${VARIANT_CLASSES[resolved]} ${className}`}
    >
      {showDot && (
        <span className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[resolved]}`} />
      )}
      {label}
    </span>
  )
}
