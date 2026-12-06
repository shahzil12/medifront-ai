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
  badge,
  title,
  subtitle,
  avatarSrc,
  avatarAlt,
  actions,
}) => {
  return (
    <section className="relative mb-6 overflow-hidden rounded-xl border border-[#0F3D2E] bg-[#0F3D2E] text-white">
      <div className="relative flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-4 sm:items-center">
          {avatarSrc && (
            <img
              src={avatarSrc}
              alt={avatarAlt || title}
              className="h-12 w-12 shrink-0 rounded-xl object-cover object-top border border-white/25"
            />
          )}
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-md border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-white/90">
              {badge}
            </span>
            <h2 className="mt-1.5 truncate text-xl font-bold tracking-tight text-white sm:text-2xl">
              {title}
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-white/80 sm:text-sm">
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
