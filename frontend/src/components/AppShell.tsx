import React, { useState } from 'react'
import {
  Activity,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { User } from '../types'
import { StatusBadge } from './StatusBadge'

export interface NavItem {
  id: string
  label: string
  icon: LucideIcon
  badge?: string | number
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
  patient: 'Patient Portal',
  doctor: 'Physician Workspace',
  admin: 'Clinic Governance',
}

const ROLE_BACKGROUNDS: Record<User['role'], string> = {
  patient: '/images/hero-consultation.jpg',
  doctor: '/images/hero-doctor.jpg',
  admin: '/images/clinic-interior.jpg',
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
  pageSubtitle,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false)

  const initials = user.full_name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#1B3B35] text-white">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
            <Activity className="h-5 w-5 text-emerald-300" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">
              MediFront AI
            </div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-200/80">
              {ROLE_LABELS[user.role]}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
        <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-100/50">
          Navigation
        </div>
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive = activeTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onTabChange(item.id)
                setMobileOpen(false)
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                isActive
                  ? 'bg-white text-[#1B3B35] shadow-sm'
                  : 'text-emerald-50/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? 'text-[#1B3B35]' : 'text-emerald-200/80'
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && Number(item.badge) > 0 && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    isActive
                      ? 'bg-[#1B3B35]/10 text-[#1B3B35]'
                      : 'bg-amber-400/20 text-amber-200'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Compliance Badge & Profile Footer */}
      <div className="border-t border-white/10 p-4 space-y-3">
        <div className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-xs text-emerald-100/80">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" />
          <span>RBAC &amp; Audit Protected Session</span>
        </div>

        <div className="flex items-center gap-3 rounded-xl bg-black/15 p-3">
          {user.role === 'doctor' ? (
            <img
              src="/images/doctor-1.jpg"
              alt={user.full_name}
              className="h-9 w-9 shrink-0 rounded-full object-cover object-top ring-1 ring-emerald-300/40"
            />
          ) : user.role === 'admin' ? (
            <img
              src="/images/clinic-interior.jpg"
              alt={user.full_name}
              className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-emerald-300/40"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 text-xs font-bold text-emerald-100 ring-1 ring-emerald-300/30">
              {initials || 'MF'}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">
              {user.full_name}
            </div>
            <div className="truncate text-xs text-emerald-100/65">
              {user.email}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[#F4F7F6] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block lg:sticky lg:top-0 lg:h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw]">
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Dashboard Background Image */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden select-none"
        >
          <div className="sticky top-0 h-screen w-full">
            <img
              src={ROLE_BACKGROUNDS[user.role]}
              alt=""
              className="h-full w-full object-cover object-center opacity-45"
            />
            <div className="absolute inset-0 bg-gradient-to-br from-[#F4F7F6]/70 via-[#F4F7F6]/55 to-[#E6EFEA]/70" />
          </div>
        </div>

        <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/85 px-4 py-3.5 backdrop-blur-md sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-xl border border-[#E2E8F0] p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {pageTitle}
                </h1>
                {pageSubtitle && (
                  <p className="truncate text-xs text-slate-500 sm:text-sm">
                    {pageSubtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <StatusBadge
                label={user.role.toUpperCase()}
                variant={
                  user.role === 'admin'
                    ? 'blue'
                    : user.role === 'doctor'
                      ? 'emerald'
                      : 'slate'
                }
              />
              {user.mrn && (
                <span className="hidden rounded-lg border border-[#E2E8F0] bg-slate-50 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 sm:inline-block">
                  {user.mrn}
                </span>
              )}
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isRefreshing}
                  className="btn-secondary !px-3 !py-1.5 text-xs"
                  title="Refresh workspace data"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                  />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main
          key={activeTab}
          className="animate-fade-up relative z-10 mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8"
        >
          {children}
        </main>
      </div>
    </div>
  )
}
