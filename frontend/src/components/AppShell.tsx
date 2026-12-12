import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  LogOut,
  Menu,
  RefreshCw,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { User } from '../types'
import { getDoctorPhoto, handleDoctorPhotoError } from '../utils/format'

export interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  badge?: string | number
  group?: string
}

interface AppShellProps {
  user: User
  navItems: NavItem[]
  activeTab: string
  onTabChange: (tabId: string) => void
  onLogout: () => void
  onRefresh?: () => void
  isRefreshing?: boolean
  pageTitle: string
  pageSubtitle?: string
  children: React.ReactNode
}

const ROLE_LABELS: Record<User['role'], string> = {
  patient: 'Patient portal',
  doctor: 'Physician workspace',
  staff: 'Medical staff portal',
  admin: 'Clinic administration',
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  navItems,
  activeTab,
  onTabChange,
  onLogout,
  onRefresh,
  isRefreshing = false,
  pageTitle,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false)
  const navRef = useRef<HTMLElement | null>(null)
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [indicatorY, setIndicatorY] = useState<number>(0)
  const [hasIndicator, setHasIndicator] = useState<boolean>(false)

  useLayoutEffect(() => {
    const activeEl = itemRefs.current[activeTab]
    const containerEl = navRef.current
    if (!activeEl || !containerEl) {
      setHasIndicator(false)
      return
    }
    const topOffset = activeEl.offsetTop + (activeEl.offsetHeight - 18) / 2
    setIndicatorY(topOffset)
    setHasIndicator(true)
  }, [activeTab, navItems])

  const groupedNav = useMemo(() => {
    const groups: Array<{ label: string; items: NavItem[] }> = []
    for (const item of navItems) {
      const groupName = item.group ?? 'Navigation'
      const last = groups[groups.length - 1]
      if (!last || last.label !== groupName) {
        groups.push({ label: groupName, items: [item] })
      } else {
        last.items.push(item)
      }
    }
    return groups
  }, [navItems])

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    []
  )

  const initials = user.full_name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  const renderSidebar = (isMobileDrawer = false) => (
    <div className="flex h-full flex-col border-r border-line bg-surface text-ink">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-[6px] bg-brand text-surface">
            <Activity className="h-4 w-4" strokeWidth={1.5} />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-[-0.02em] text-brand">
              MediFront AI
            </div>
            <div className="text-xs text-muted">
              {ROLE_LABELS[user.role]}
            </div>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-[6px] p-1.5 text-muted-icon transition-colors duration-150 hover:bg-status-danger hover:text-surface"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* Grouped Navigation with transform-based sliding 2px Dark Blue left indicator */}
      <nav
        ref={isMobileDrawer ? undefined : navRef}
        className="sidebar-scroll-hidden relative flex-1 space-y-4 overflow-y-auto px-3 py-4"
      >
        {!isMobileDrawer && hasIndicator && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-0 z-10 h-[18px] w-[2px] rounded-full bg-brand transition-transform duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateY(${indicatorY}px)` }}
          />
        )}

        {groupedNav.map((group) => (
          <div key={group.label} className="space-y-0.5">
            <div className="px-3 pb-1 text-xs font-medium text-muted">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon
              const isActive = activeTab === item.id
              return (
                <button
                  key={item.id}
                  ref={
                    isMobileDrawer
                      ? undefined
                      : (el) => {
                          itemRefs.current[item.id] = el
                        }
                  }
                  type="button"
                  onClick={() => {
                    onTabChange(item.id)
                    setMobileOpen(false)
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex w-full items-center justify-between rounded-[6px] py-1.5 pl-3.5 pr-2.5 text-left text-sm transition-colors duration-150 ease-out ${
                    isActive
                      ? 'bg-tint font-medium text-brand'
                      : 'font-normal text-muted hover:bg-tint-soft hover:text-ink'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors duration-150 ${
                        isActive ? 'text-brand' : 'text-muted-icon'
                      }`}
                      strokeWidth={1.5}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && Number(item.badge) > 0 && (
                    <span className="ml-2 shrink-0 text-xs font-medium text-muted tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Compact User Footer */}
      <div className="space-y-2.5 border-t border-line px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          {user.role === 'doctor' ? (
            <img
              src={getDoctorPhoto(user.doctor_id, {
                avatarUrl: user.avatar_url,
                gender: user.gender,
                fullName: user.full_name,
              })}
              alt={user.full_name}
              onError={(e) =>
                handleDoctorPhotoError(e, user.doctor_id, {
                  gender: user.gender,
                  fullName: user.full_name,
                })
              }
              className="h-8 w-8 shrink-0 rounded-full border border-line object-cover object-top"
            />
          ) : user.role === 'admin' ? (
            <img
              src="/images/clinic-interior.jpg"
              alt={user.full_name}
              className="h-8 w-8 shrink-0 rounded-full border border-line object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-tint text-xs font-medium text-brand">
              {initials || 'MF'}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-ink">
              {user.full_name}
            </div>
            <div className="truncate text-xs text-muted">
              {user.email} · <span className="capitalize">{user.role}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-[6px] border border-status-danger bg-status-danger px-3 py-1.5 text-xs font-medium text-surface transition-colors duration-150 hover:border-status-danger-ink hover:bg-status-danger-ink active:scale-[0.98]"
        >
          <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
          Sign out
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-surface text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[268px] shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen">
        {renderSidebar(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/30 transition-opacity duration-150"
            onClick={() => setMobileOpen(false)}
          />
          <div className="animate-modal-in floating-layer relative z-10 w-68 max-w-[85vw]">
            {renderSidebar(true)}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-tint-soft">
        {/* Subtle Clinical Interior Workspace Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 lg:left-[268px]"
        >
          <img
            src="/images/workspace-backdrop.jpg"
            alt=""
            className="h-full w-full object-cover object-center opacity-[0.22]"
          />
        </div>

        <header className="sticky top-0 z-20 border-b border-line bg-surface px-5 py-4 sm:px-8">
          <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-[6px] border border-line p-2 text-brand hover:bg-tint lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-4 w-4" strokeWidth={1.5} />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink">
                  {pageTitle}
                </h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              {user.mrn && (
                <span className="hidden rounded-[6px] border border-line bg-tint-soft px-2.5 py-1 font-mono text-xs font-medium text-ink sm:inline-block">
                  {user.mrn}
                </span>
              )}
              <span className="hidden text-xs text-muted md:inline">
                {todayFormatted}
              </span>
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isRefreshing}
                  aria-label="Refresh workspace data"
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-brand bg-tint px-3.5 py-1.5 text-xs font-semibold text-brand transition-colors duration-150 hover:bg-brand hover:text-surface active:scale-[0.98] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                    strokeWidth={1.5}
                  />
                  <span>Refresh</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main
          key={activeTab}
          className="animate-page-enter relative z-10 mx-auto w-full max-w-[1280px] flex-1 p-5 sm:p-8"
        >
          {children}
        </main>
      </div>
    </div>
  )
}
