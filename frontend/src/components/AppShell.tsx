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
import { getDoctorPhoto } from '../utils/format'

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
  admin: 'Clinic Administration',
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
    <div className="flex h-full flex-col bg-[#0F3D2E] text-white">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/10">
            <Activity className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">
              MediFront AI
            </div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-white/65">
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
              className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition duration-150 ${
                isActive
                  ? 'bg-white text-[#0F3D2E]'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? 'text-[#0F3D2E]' : 'text-white/70'
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {item.badge !== undefined && Number(item.badge) > 0 && (
                <span
                  className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                    isActive
                      ? 'border-[#CBD8D1] bg-[#F2F6F4] text-[#0F3D2E]'
                      : 'border-white/15 bg-white/10 text-white/80'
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
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/75">
          <ShieldCheck className="h-4 w-4 shrink-0 text-white/70" />
          <span>Protected Clinical Session</span>
        </div>

        <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/15 p-3">
          {user.role === 'doctor' ? (
            <img
              src={getDoctorPhoto(user.doctor_id, {
                avatarUrl: user.avatar_url,
                gender: user.gender,
                fullName: user.full_name,
              })}
              alt={user.full_name}
              className="h-9 w-9 shrink-0 rounded-full object-cover object-top border border-white/25"
            />
          ) : user.role === 'admin' ? (
            <img
              src="/images/clinic-interior.jpg"
              alt={user.full_name}
              className="h-9 w-9 shrink-0 rounded-full object-cover border border-white/25"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-xs font-bold text-white">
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
    <div className="flex min-h-screen bg-[#F7F8F7] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block lg:sticky lg:top-0 lg:h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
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
            <div className="absolute inset-0 bg-[#F4F7F6]/65" />
          </div>
        </div>

        <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 px-4 py-3.5 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-lg border border-[#E2E8F0] p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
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
              <span className="rounded-md border border-[#E2E8F0] bg-[#F7F8F7] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-700">
                {user.role}
              </span>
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
