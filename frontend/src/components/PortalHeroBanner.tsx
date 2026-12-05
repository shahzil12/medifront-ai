import React from 'react'

interface PortalHeroBannerProps {
  imageSrc: string
  imageAlt: string
  badge: string
  title: string
  subtitle: string
  avatarSrc?: string
  avatarAlt?: string
  actions?: React.ReactNode
}

export const PortalHeroBanner: React.FC<PortalHeroBannerProps> = ({
  imageSrc,
  imageAlt,
  badge,
  title,
  subtitle,
  avatarSrc,
  avatarAlt,
  actions,
}) => {
  return (
    <section className="relative mb-6 overflow-hidden rounded-2xl border border-[#1B3B35]/20 bg-[#1B3B35] text-white shadow-sm">
      <img
        src={imageSrc}
        alt={imageAlt}
        className="absolute inset-0 h-full w-full object-cover object-center opacity-30"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#1B3B35] via-[#1B3B35]/90 to-[#1B3B35]/65" />

      <div className="relative flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4 sm:items-center">
          {avatarSrc && (
            <img
              src={avatarSrc}
              alt={avatarAlt || title}
              className="h-14 w-14 shrink-0 rounded-2xl object-cover object-top ring-2 ring-emerald-300/40 shadow-md"
            />
          )}
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
              {badge}
            </span>
            <h2 className="mt-1.5 truncate text-xl font-bold tracking-tight text-white sm:text-2xl">
              {title}
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-emerald-100/85 sm:text-sm">
              {subtitle}
            </p>
          </div>
        </div>

        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {actions}
          </div>
        )}
      </div>
    </section>
  )
}
