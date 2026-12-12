import React from 'react'

interface PortalHeroBannerProps {
  imageSrc: string
  imageAlt: string
  badge: string
  title: string
  subtitle: string
  avatarSrc?: string
  avatarAlt?: string
  onAvatarError?: React.ReactEventHandler<HTMLImageElement>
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
  onAvatarError,
  actions,
}) => {
  return (
    <section className="relative mb-6 overflow-hidden rounded-[10px] border border-brand bg-brand text-surface">
      {/* Background clinical photograph kept clear of left text column */}
      <img
        src={imageSrc}
        alt={imageAlt}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{ objectPosition: '70% center' }}
      />
      {/* Directional Dark Blue overlay */}
      <div aria-hidden="true" className="hero-scrim pointer-events-none absolute inset-0" />

      <div className="relative flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex max-w-[600px] items-start gap-4 sm:items-center">
          {avatarSrc && (
            <img
              src={avatarSrc}
              alt={avatarAlt || title}
              onError={onAvatarError}
              className="h-14 w-14 shrink-0 rounded-full border border-white/40 object-cover object-top"
            />
          )}
          <div className="min-w-0">
            <span className="animate-fade-up inline-flex items-center gap-1.5 rounded-full border border-white/35 px-3 py-0.5 text-xs font-medium text-surface">
              {badge}
            </span>
            <h2 className="animate-fade-up-1 mt-2.5 truncate text-xl font-semibold tracking-[-0.02em] leading-[1.2] text-surface sm:text-2xl">
              {title}
            </h2>
            <p className="animate-fade-up-2 mt-1.5 max-w-[540px] text-sm leading-relaxed text-white/90">
              {subtitle}
            </p>
          </div>
        </div>

        {actions && (
          <div className="animate-fade-up-3 flex shrink-0 flex-wrap items-center gap-2.5">
            {actions}
          </div>
        )}
      </div>
    </section>
  )
}
