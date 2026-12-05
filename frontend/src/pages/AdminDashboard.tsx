import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Database,
  FilePlus2,
  Hash,
  LayoutDashboard,
  PhoneForwarded,
  Save,
  Settings,
  ShieldCheck,
  Stethoscope,
  ToggleLeft,
  ToggleRight,
  Users,
} from 'lucide-react'
import { adminApi, extractErrorMessage, ragApi } from '../api/client'
import { AppShell, type NavItem } from '../components/AppShell'
import { PortalHeroBanner } from '../components/PortalHeroBanner'
import { StatusBadge } from '../components/StatusBadge'
import type {
  AdminDoctorItem,
  AdminOverview,
  AuditLogEntry,
  ClinicSettings,
  EscalationItem,
  RagKnowledgeDoc,
  User,
} from '../types'
import { formatDateTime, truncateHash } from '../utils/format'

interface AdminDashboardProps {
  user: User
  onLogout: () => void
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<string>('overview')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [bannerError, setBannerError] = useState<string | null>(null)
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null)

  const [overview, setOverview] = useState<AdminOverview>({
    total_patients: 0,
    total_doctors: 0,
    today_appointments: 0,
    indexed_knowledge_docs: 0,
    open_escalations: 0,
  })
  const [doctors, setDoctors] = useState<AdminDoctorItem[]>([])
  const [settings, setSettings] = useState<ClinicSettings>({
    clinic_name: 'MediFront Clinical Center',
    min_notice_minutes: 60,
    late_grace_minutes: 15,
    cosine_threshold: 0.72,
  })
  const [knowledgeDocs, setKnowledgeDocs] = useState<RagKnowledgeDoc[]>([])
  const [escalations, setEscalations] = useState<EscalationItem[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])

  // Interactive loading states
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)

  // Knowledge Base form
  const [kbForm, setKbForm] = useState({
    title: '',
    category: 'Doctor Care-Guideline',
    content: '',
  })
  const [creatingKb, setCreatingKb] = useState(false)

  // Escalation resolve notes
  const [resolutionNotes, setResolutionNotes] = useState<Record<number, string>>(
    {}
  )
  const [resolvingEscId, setResolvingEscId] = useState<number | null>(null)

  const loadAll = useCallback(async () => {
    setIsRefreshing(true)
    setBannerError(null)
    const [ovRes, docRes, setRes, kbRes, escRes, logRes] =
      await Promise.allSettled([
        adminApi.getOverview(),
        adminApi.getDoctors(),
        adminApi.getSettings(),
        ragApi.getKnowledge(),
        adminApi.getEscalations(),
        adminApi.getAuditLogs(),
      ])

    if (ovRes.status === 'fulfilled') setOverview(ovRes.value)
    if (docRes.status === 'fulfilled') setDoctors(docRes.value)
    if (setRes.status === 'fulfilled') setSettings(setRes.value)
    if (kbRes.status === 'fulfilled') setKnowledgeDocs(kbRes.value)
    if (escRes.status === 'fulfilled') setEscalations(escRes.value)
    if (logRes.status === 'fulfilled') setAuditLogs(logRes.value)

    const firstRejected = [ovRes, docRes, setRes, kbRes, escRes, logRes].find(
      (r): r is PromiseRejectedResult => r.status === 'rejected'
    )
    if (firstRejected) {
      setBannerError(
        extractErrorMessage(
          firstRejected.reason,
          'Unable to load some admin governance data from backend.'
        )
      )
    }
    setIsRefreshing(false)
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const handleVerifyDoctor = async (doctorId: number) => {
    setTogglingId(`verify-${doctorId}`)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await adminApi.verifyDoctor(doctorId)
      setBannerSuccess(`Updated verification status for Doctor #${doctorId}.`)
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to toggle doctor verification.')
      )
    } finally {
      setTogglingId(null)
    }
  }

  const handleToggleActive = async (userId: number) => {
    setTogglingId(`active-${userId}`)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await adminApi.toggleUserActive(userId)
      setBannerSuccess(`Updated account status for User #${userId}.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to toggle user status.'))
    } finally {
      setTogglingId(null)
    }
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingSettings(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      const updated = await adminApi.updateSettings({
        clinic_name: settings.clinic_name.trim(),
        min_notice_minutes: Number(settings.min_notice_minutes),
        late_grace_minutes: Number(settings.late_grace_minutes),
        cosine_threshold: Number(settings.cosine_threshold),
      })
      setSettings(updated)
      setBannerSuccess('Clinic operational settings saved.')
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to update clinic settings.')
      )
    } finally {
      setSavingSettings(false)
    }
  }

  const handleCreateKnowledge = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreatingKb(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await ragApi.createKnowledge({
        title: kbForm.title.trim(),
        category: kbForm.category,
        content: kbForm.content.trim(),
      })
      setBannerSuccess(
        'Knowledge document submitted. Doctor Care-Guidelines await physician approval before indexing.'
      )
      setKbForm({
        title: '',
        category: 'Doctor Care-Guideline',
        content: '',
      })
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to add knowledge base document.')
      )
    } finally {
      setCreatingKb(false)
    }
  }

  const handleResolveEscalation = async (escalationId: number) => {
    const note = (resolutionNotes[escalationId] || '').trim()
    if (!note) {
      setBannerError('Please provide a resolution note.')
      return
    }
    setResolvingEscId(escalationId)
    setBannerError(null)
    try {
      await adminApi.resolveEscalation(escalationId, note)
      setBannerSuccess(`Escalation #${escalationId} resolved.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to resolve escalation.'))
    } finally {
      setResolvingEscId(null)
    }
  }

  const openEscCount = useMemo(
    () =>
      escalations.filter((e) => e.status.toLowerCase() !== 'resolved').length,
    [escalations]
  )

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Clinic Overview', icon: LayoutDashboard },
    {
      id: 'doctors',
      label: 'Physician Directory',
      icon: Stethoscope,
      badge: doctors.length || undefined,
    },
    { id: 'settings', label: 'Clinic Settings', icon: Settings },
    {
      id: 'knowledge',
      label: 'Knowledge Base',
      icon: BookOpen,
      badge: knowledgeDocs.length || undefined,
    },
    {
      id: 'audit',
      label: 'Escalations & Audit',
      icon: ShieldCheck,
      badge: openEscCount || undefined,
    },
  ]

  return (
    <AppShell
      user={user}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLogout={onLogout}
      onRefresh={loadAll}
      isRefreshing={isRefreshing}
      pageTitle="Admin Governance Dashboard"
      pageSubtitle="Clinic metrics, physician verification, RAG knowledge governance, and SHA-256 audit chain"
    >
      <PortalHeroBanner
        imageSrc="/images/clinic-interior.jpg"
        imageAlt="MediFront Clinic Operations Center"
        badge={`Clinic Governance · ${settings.clinic_name}`}
        title="Clinic Operations & Audit Command"
        subtitle={`${overview.total_doctors} physicians · ${overview.indexed_knowledge_docs} indexed RAG docs · ${overview.open_escalations} open escalations`}
        actions={
          <div className="flex flex-wrap gap-2">
            {activeTab !== 'doctors' && (
              <button
                type="button"
                onClick={() => setActiveTab('doctors')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#1B3B35] shadow-sm transition hover:bg-emerald-50"
              >
                <Stethoscope className="h-3.5 w-3.5" />
                Physicians
              </button>
            )}
            {activeTab !== 'audit' && (
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Audit &amp; Escalations
              </button>
            )}
          </div>
        }
      />

      {bannerError && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{bannerError}</span>
        </div>
      )}

      {bannerSuccess && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{bannerSuccess}</span>
        </div>
      )}

      {/* 5-Card Overview Metrics Row */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Patients</span>
            <Users className="h-4 w-4 text-[#1B3B35]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {overview.total_patients}
          </div>
          <div className="mt-1 text-xs text-slate-500">Registered MRNs</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Physicians</span>
            <Stethoscope className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {overview.total_doctors}
          </div>
          <div className="mt-1 text-xs text-slate-500">Clinic roster</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Today&apos;s Visits</span>
            <CalendarDays className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {overview.today_appointments}
          </div>
          <div className="mt-1 text-xs text-slate-500">Scheduled today</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Indexed Docs</span>
            <Database className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {overview.indexed_knowledge_docs}
          </div>
          <div className="mt-1 text-xs text-slate-500">RAG active vectors</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Open Escalations</span>
            <PhoneForwarded className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-700">
            {overview.open_escalations}
          </div>
          <div className="mt-1 text-xs text-slate-500">Awaiting resolution</div>
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="clinical-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Active Operational Policies
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="text-xs font-semibold text-[#1B3B35] hover:underline"
              >
                Edit Settings
              </button>
            </div>
            <dl className="divide-y divide-[#E2E8F0] text-sm">
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-500">Clinic Name</dt>
                <dd className="font-semibold text-slate-900">
                  {settings.clinic_name}
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-500">Minimum Booking Notice</dt>
                <dd className="font-semibold text-slate-900">
                  {settings.min_notice_minutes} min
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-500">Late Arrival Grace Window</dt>
                <dd className="font-semibold text-slate-900">
                  {settings.late_grace_minutes} min
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-slate-500">RAG Cosine Threshold</dt>
                <dd className="font-mono font-semibold text-[#1B3B35]">
                  {settings.cosine_threshold}
                </dd>
              </div>
            </dl>
          </div>

          <div className="clinical-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Recent Audit Trail Events
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className="text-xs font-semibold text-[#1B3B35] hover:underline"
              >
                View Full Chain
              </button>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No audit events logged yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {auditLogs.slice(0, 5).map((log, idx) => (
                  <div
                    key={log.id ?? idx}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F4F7F6]/60 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-slate-800">
                        {log.action} · {log.resource}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {log.actor} ({log.role}) ·{' '}
                        {formatDateTime(log.timestamp)}
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 border border-[#E2E8F0]">
                      {truncateHash(log.entry_hash, 12)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PHYSICIAN DIRECTORY */}
      {activeTab === 'doctors' && (
        <div className="clinical-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Physician Directory &amp; Licensure Governance
              </h2>
              <p className="text-xs text-slate-500">
                Verify PMC credentials and activate/deactivate physician
                accounts
              </p>
            </div>
            <StatusBadge
              label={`${doctors.length} Physicians`}
              variant="slate"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F4F7F6] text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-3">Physician</th>
                  <th className="px-6 py-3">Specialty</th>
                  <th className="px-6 py-3">PMC License</th>
                  <th className="px-6 py-3">Verification</th>
                  <th className="px-6 py-3">Account</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {doctors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-8 text-center text-xs text-slate-500"
                    >
                      No physicians registered in the directory.
                    </td>
                  </tr>
                ) : (
                  doctors.map((doc, idx) => (
                    <tr key={doc.doctor_id} className="hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={`/images/doctor-${(idx % 3) + 1}.jpg`}
                            alt={doc.full_name}
                            className="h-10 w-10 shrink-0 rounded-xl border border-[#E2E8F0] object-cover object-top"
                          />
                          <div>
                            <div className="font-semibold text-slate-900">
                              {doc.full_name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {doc.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs font-medium text-slate-700">
                        {doc.specialty}
                      </td>
                      <td className="px-6 py-4 font-mono text-xs text-slate-600">
                        {doc.pmc_license}
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge
                          label={doc.is_verified ? 'Verified' : 'Unverified'}
                          variant={doc.is_verified ? 'emerald' : 'amber'}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge
                          label={doc.is_active ? 'Active' : 'Deactivated'}
                          variant={doc.is_active ? 'emerald' : 'red'}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={togglingId === `verify-${doc.doctor_id}`}
                            onClick={() => handleVerifyDoctor(doc.doctor_id)}
                            className="btn-secondary !px-3 !py-1.5 text-xs"
                          >
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                            {doc.is_verified ? 'Revoke Verify' : 'Verify PMC'}
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === `active-${doc.user_id}`}
                            onClick={() => handleToggleActive(doc.user_id)}
                            className="btn-secondary !px-3 !py-1.5 text-xs"
                          >
                            {doc.is_active ? (
                              <>
                                <ToggleRight className="h-4 w-4 text-emerald-600" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <ToggleLeft className="h-4 w-4 text-rose-500" />
                                Activate
                              </>
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CLINIC SETTINGS */}
      {activeTab === 'settings' && (
        <div className="clinical-card max-w-2xl p-6">
          <div className="mb-5">
            <h2 className="text-base font-bold text-slate-900">
              Clinic Operational Settings
            </h2>
            <p className="text-xs text-slate-500">
              Configure scheduling windows, late arrival standby grace, and RAG
              similarity threshold
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Clinic Name
              </label>
              <input
                type="text"
                required
                value={settings.clinic_name}
                onChange={(e) =>
                  setSettings({ ...settings, clinic_name: e.target.value })
                }
                className="clinical-input"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Min Notice (Minutes)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={settings.min_notice_minutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      min_notice_minutes: Number(e.target.value),
                    })
                  }
                  className="clinical-input"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Late Grace (Minutes)
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={settings.late_grace_minutes}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      late_grace_minutes: Number(e.target.value),
                    })
                  }
                  className="clinical-input"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Cosine Threshold (0–1)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={1}
                  required
                  value={settings.cosine_threshold}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      cosine_threshold: Number(e.target.value),
                    })
                  }
                  className="clinical-input font-mono"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingSettings}
                className="btn-primary"
              >
                <Save className="h-4 w-4" />
                {savingSettings ? 'Saving Settings...' : 'Save Clinic Settings'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: KNOWLEDGE BASE MANAGER */}
      {activeTab === 'knowledge' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="clinical-card p-6 lg:col-span-5">
            <div className="mb-4 flex items-center gap-2">
              <FilePlus2 className="h-4 w-4 text-[#1B3B35]" />
              <h2 className="text-base font-bold text-slate-900">
                Add Knowledge Document
              </h2>
            </div>
            <p className="mb-4 text-xs text-slate-500">
              Documents under &ldquo;Doctor Care-Guideline&rdquo; require
              physician sign-off before entering patient RAG retrieval.
            </p>

            <form onSubmit={handleCreateKnowledge} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Document Title *
                </label>
                <input
                  type="text"
                  required
                  value={kbForm.title}
                  onChange={(e) =>
                    setKbForm({ ...kbForm, title: e.target.value })
                  }
                  placeholder="Post-Appendectomy Wound Care Protocol"
                  className="clinical-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Category *
                </label>
                <select
                  value={kbForm.category}
                  onChange={(e) =>
                    setKbForm({ ...kbForm, category: e.target.value })
                  }
                  className="clinical-input"
                >
                  <option value="Doctor Care-Guideline">
                    Doctor Care-Guideline
                  </option>
                  <option value="Post-Care FAQ">Post-Care FAQ</option>
                  <option value="Clinic Policy">Clinic Policy</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Guideline Content *
                </label>
                <textarea
                  rows={6}
                  required
                  value={kbForm.content}
                  onChange={(e) =>
                    setKbForm({ ...kbForm, content: e.target.value })
                  }
                  placeholder="Enter verified post-care educational instructions, red-flag symptoms, and hydration guidelines..."
                  className="clinical-input"
                />
              </div>

              <button
                type="submit"
                disabled={creatingKb}
                className="btn-primary w-full"
              >
                <FilePlus2 className="h-4 w-4" />
                {creatingKb ? 'Uploading...' : 'Submit to Knowledge Base'}
              </button>
            </form>
          </div>

          <div className="clinical-card p-6 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Indexed &amp; Pending Documents
              </h2>
              <StatusBadge
                label={`${knowledgeDocs.length} Total`}
                variant="slate"
              />
            </div>

            {knowledgeDocs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No documents found in the RAG knowledge base.
              </p>
            ) : (
              <div className="space-y-3">
                {knowledgeDocs.map((doc) => {
                  const docId = doc.doc_id ?? doc.id ?? 0
                  return (
                    <div
                      key={docId}
                      className="rounded-2xl border border-[#E2E8F0] bg-[#F4F7F6]/60 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {doc.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500">
                            Category: {doc.category}
                          </div>
                        </div>
                        <StatusBadge
                          label={
                            doc.is_approved
                              ? 'Approved · Indexed'
                              : 'Awaiting Doctor Approval'
                          }
                          variant={doc.is_approved ? 'emerald' : 'amber'}
                        />
                      </div>
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600">
                        {doc.content}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: ESCALATIONS & HASH-CHAINED AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          {/* Escalations */}
          <div className="clinical-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PhoneForwarded className="h-4 w-4 text-rose-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Patient Escalations Queue
                </h2>
              </div>
              <StatusBadge
                label={`${openEscCount} Open`}
                variant={openEscCount > 0 ? 'red' : 'emerald'}
              />
            </div>

            {escalations.length === 0 ? (
              <p className="text-xs text-slate-500">No escalations found.</p>
            ) : (
              <div className="grid gap-3.5 md:grid-cols-2">
                {escalations.map((esc) => {
                  const isResolved = esc.status.toLowerCase() === 'resolved'
                  return (
                    <div
                      key={esc.id}
                      className="rounded-2xl border border-[#E2E8F0] bg-[#F4F7F6]/60 p-4 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {esc.patient_name || `Escalation #${esc.id}`}
                        </span>
                        <StatusBadge
                          label={esc.status}
                          variant={isResolved ? 'emerald' : 'red'}
                        />
                      </div>
                      <p className="text-xs text-slate-700">{esc.reason}</p>
                      {isResolved ? (
                        esc.resolution_note && (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                            Resolution: {esc.resolution_note}
                          </div>
                        )
                      ) : (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={resolutionNotes[esc.id] || ''}
                            onChange={(e) =>
                              setResolutionNotes({
                                ...resolutionNotes,
                                [esc.id]: e.target.value,
                              })
                            }
                            placeholder="Resolution note..."
                            className="clinical-input !py-2 text-xs"
                          />
                          <button
                            type="button"
                            disabled={resolvingEscId === esc.id}
                            onClick={() => handleResolveEscalation(esc.id)}
                            className="btn-primary shrink-0 !px-3 !py-2 text-xs"
                          >
                            {resolvingEscId === esc.id ? 'Saving...' : 'Resolve'}
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Hash-Chained Audit Trail */}
          <div className="clinical-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
              <div className="flex items-center gap-2">
                <Hash className="h-4 w-4 text-[#1B3B35]" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Tamper-Evident SHA-256 Audit Trail
                  </h2>
                  <p className="text-xs text-slate-500">
                    Immutable hash-chained clinical and governance log entries
                  </p>
                </div>
              </div>
              <StatusBadge
                label={`${auditLogs.length} Entries`}
                variant="emerald"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E2E8F0] bg-[#F4F7F6] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Timestamp</th>
                    <th className="px-5 py-3">Actor</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Action</th>
                    <th className="px-5 py-3">Resource</th>
                    <th className="px-5 py-3">Details</th>
                    <th className="px-5 py-3">SHA-256 Entry Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-8 text-center text-slate-500"
                      >
                        No audit log entries available.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log, idx) => (
                      <tr key={log.id ?? idx} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                          {formatDateTime(log.timestamp)}
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                          {log.actor}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge label={log.role} variant="slate" />
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-[#1B3B35]">
                          {log.action}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-slate-700">
                          {log.resource}
                        </td>
                        <td className="max-w-xs truncate px-5 py-3.5 text-slate-600">
                          {typeof log.details === 'string'
                            ? log.details
                            : log.details
                              ? JSON.stringify(log.details)
                              : '—'}
                        </td>
                        <td
                          className="px-5 py-3.5 font-mono text-[11px] text-slate-600"
                          title={log.entry_hash}
                        >
                          <span className="rounded border border-[#E2E8F0] bg-slate-50 px-2 py-0.5">
                            {truncateHash(log.entry_hash, 18)}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  )
}
