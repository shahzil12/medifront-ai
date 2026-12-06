import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Database,
  FilePlus2,
  Filter,
  LayoutDashboard,
  Pencil,
  PhoneForwarded,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Stethoscope,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Upload,
  User as UserIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import {
  TOKEN_STORAGE_KEY,
  adminApi,
  extractErrorMessage,
  getAlertsWebSocketUrl,
  ragApi,
} from '../api/client'
import { AppShell, type NavItem } from '../components/AppShell'
import { MyProfilePanel } from '../components/MyProfilePanel'
import { PortalHeroBanner } from '../components/PortalHeroBanner'
import { StatusBadge } from '../components/StatusBadge'
import type {
  AdminDoctorItem,
  AdminOverview,
  AuditLogEntry,
  ClinicSettings,
  EscalationItem,
  RagKnowledgeDoc,
  RagRetrieveResponse,
  SpecialtyItem,
  User,
} from '../types'
import { formatDateTime, getDoctorPhoto, truncateHash } from '../utils/format'

interface AdminDashboardProps {
  user: User
  onLogout: () => void
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<string>('overview')
  const [profileUser, setProfileUser] = useState<User>(user)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [bannerError, setBannerError] = useState<string | null>(null)
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null)
  const [liveAlert, setLiveAlert] = useState<string | null>(null)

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
  const [specialties, setSpecialties] = useState<SpecialtyItem[]>([])
  const [escalations, setEscalations] = useState<EscalationItem[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])

  // Interactive loading states
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)

  // Add Physician state
  const [showAddDoctor, setShowAddDoctor] = useState(false)
  const [creatingDoctor, setCreatingDoctor] = useState(false)
  const [newDoctorForm, setNewDoctorForm] = useState({
    full_name: '',
    email: '',
    password: '',
    specialty: '',
    pmc_license: '',
    phone: '',
    gender: '',
    is_verified: true,
  })

  // Knowledge Base form (file upload or direct text)
  const [kbForm, setKbForm] = useState({
    title: '',
    category: 'Clinic FAQ',
    specialty_id: '' as number | '',
    content: '',
  })
  const [kbFile, setKbFile] = useState<File | null>(null)
  const [creatingKb, setCreatingKb] = useState(false)
  const [busyDocId, setBusyDocId] = useState<number | null>(null)

  // Edit Knowledge Doc state
  const [editingDoc, setEditingDoc] = useState<{
    id: number
    title: string
    category: string
    specialty_id: number | ''
    content: string
  } | null>(null)
  const [savingEditDoc, setSavingEditDoc] = useState(false)

  // Retrieval & Similarity Tester state
  const [testQuery, setTestQuery] = useState('')
  const [testScope, setTestScope] = useState<'clinic_general_voice' | 'patient_post_care'>('clinic_general_voice')
  const [testSpecialtyId, setTestSpecialtyId] = useState<number | ''>('')
  const [testingRetrieval, setTestingRetrieval] = useState(false)
  const [retrieveResult, setRetrieveResult] = useState<RagRetrieveResponse | null>(null)
  const [showExcludedChunks, setShowExcludedChunks] = useState(false)

  // Escalation resolve notes & filters
  const [resolutionNotes, setResolutionNotes] = useState<Record<number, string>>(
    {}
  )
  const [resolvingEscId, setResolvingEscId] = useState<number | null>(null)
  const [escSearch, setEscSearch] = useState('')
  const [escStatusFilter, setEscStatusFilter] = useState<'all' | 'open' | 'resolved'>('all')

  // Audit Trail search & filters
  const [auditSearch, setAuditSearch] = useState('')
  const [auditRoleFilter, setAuditRoleFilter] = useState<string>('all')
  const [auditActionFilter, setAuditActionFilter] = useState<string>('all')
  const [auditResourceFilter, setAuditResourceFilter] = useState<string>('all')

  const loadAll = useCallback(async () => {
    setIsRefreshing(true)
    setBannerError(null)
    const [ovRes, docRes, setRes, kbRes, specRes, escRes, logRes] =
      await Promise.allSettled([
        adminApi.getOverview(),
        adminApi.getDoctors(),
        adminApi.getSettings(),
        ragApi.getKnowledge(),
        ragApi.getSpecialties(),
        adminApi.getEscalations(),
        adminApi.getAuditLogs(),
      ])

    if (ovRes.status === 'fulfilled') setOverview(ovRes.value)
    if (docRes.status === 'fulfilled') setDoctors(docRes.value)
    if (setRes.status === 'fulfilled') setSettings(setRes.value)
    if (kbRes.status === 'fulfilled') setKnowledgeDocs(kbRes.value)
    if (specRes.status === 'fulfilled') setSpecialties(specRes.value)
    if (escRes.status === 'fulfilled') setEscalations(escRes.value)
    if (logRes.status === 'fulfilled') setAuditLogs(logRes.value)

    const firstRejected = [ovRes, docRes, setRes, kbRes, specRes, escRes, logRes].find(
      (r): r is PromiseRejectedResult => r.status === 'rejected'
    )
    if (firstRejected) {
      setBannerError(
        extractErrorMessage(
          firstRejected.reason,
          'Unable to load some admin data from the server.'
        )
      )
    }
    setIsRefreshing(false)
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY)
    if (!token) return
    const ws = new WebSocket(getAlertsWebSocketUrl(token))
    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as {
          type?: string
          risk_level?: string
          patient_email?: string
          mrn?: string | null
          summary?: string
        }
        if (data.type === 'ESCALATION_ALERT') {
          setLiveAlert(
            `[${data.risk_level ?? 'High'} Risk] ${data.patient_email ?? 'Patient'}${data.mrn ? ` (${data.mrn})` : ''}: ${data.summary ?? 'Urgent callback requested'}`
          )
          void loadAll()
        }
      } catch {
        // ignore malformed WS frames
      }
    }
    return () => {
      ws.close()
    }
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

  const handleCreateDoctor = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreatingDoctor(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      const created = await adminApi.createDoctor({
        full_name: newDoctorForm.full_name.trim(),
        email: newDoctorForm.email.trim(),
        password: newDoctorForm.password,
        specialty: newDoctorForm.specialty.trim(),
        pmc_license: newDoctorForm.pmc_license.trim(),
        phone: newDoctorForm.phone.trim() || undefined,
        gender: newDoctorForm.gender || undefined,
        is_verified: newDoctorForm.is_verified,
      })
      setBannerSuccess(
        `Added physician ${created.full_name} (${created.specialty})${created.is_verified ? ' — now visible on the landing page.' : '.'}`
      )
      setNewDoctorForm({
        full_name: '',
        email: '',
        password: '',
        specialty: '',
        pmc_license: '',
        phone: '',
        gender: '',
        is_verified: true,
      })
      setShowAddDoctor(false)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to add physician.'))
    } finally {
      setCreatingDoctor(false)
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
    if (!kbFile && !kbForm.content.trim()) {
      setBannerError('Please attach a .pdf/.docx/.txt file or enter guideline text.')
      return
    }
    setCreatingKb(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      let created: RagKnowledgeDoc
      if (kbFile) {
        const fd = new FormData()
        fd.append('file', kbFile)
        fd.append('category', kbForm.category)
        if (kbForm.title.trim()) fd.append('title', kbForm.title.trim())
        if (kbForm.content.trim()) fd.append('content', kbForm.content.trim())
        if (typeof kbForm.specialty_id === 'number') {
          fd.append('specialty_id', String(kbForm.specialty_id))
        }
        created = await ragApi.uploadKnowledge(fd)
      } else {
        created = await ragApi.createKnowledge({
          title: kbForm.title.trim(),
          category: kbForm.category,
          content: kbForm.content.trim(),
          specialty_id:
            typeof kbForm.specialty_id === 'number' ? kbForm.specialty_id : null,
        })
      }

      if (created.status === 'Rejected' || created.status === 'Failed') {
        setBannerError(
          `Document "${created.title}" marked ${created.status}: ${created.error_message || 'Processing error'}`
        )
      } else {
        setBannerSuccess(
          created.message ||
            'Document added and published to the knowledge base.'
        )
      }
      setKbForm({
        title: '',
        category: 'Clinic FAQ',
        specialty_id: '',
        content: '',
      })
      setKbFile(null)
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to add knowledge base document.')
      )
    } finally {
      setCreatingKb(false)
    }
  }

  const handleUpdateKnowledge = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingDoc) return
    setSavingEditDoc(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await ragApi.updateKnowledge(editingDoc.id, {
        title: editingDoc.title.trim(),
        category: editingDoc.category,
        specialty_id:
          typeof editingDoc.specialty_id === 'number'
            ? editingDoc.specialty_id
            : 0,
        content: editingDoc.content.trim(),
      })
      setBannerSuccess(`Document "${editingDoc.title}" re-indexed atomically.`)
      setEditingDoc(null)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to update knowledge document.'))
    } finally {
      setSavingEditDoc(false)
    }
  }

  const handleRetryKnowledge = async (docId: number) => {
    setBusyDocId(docId)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      const retried = await ragApi.retryKnowledge(docId)
      if (retried.status === 'Indexed') {
        setBannerSuccess(`Document #${docId} re-indexed successfully.`)
      } else {
        setBannerError(`Retry finished with status ${retried.status}: ${retried.error_message || ''}`)
      }
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to retry indexing.'))
    } finally {
      setBusyDocId(null)
    }
  }

  const handleDeleteKnowledge = async (docId: number, title: string) => {
    setBusyDocId(docId)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await ragApi.deleteKnowledge(docId)
      setBannerSuccess(`Archived "${title}" from the knowledge base.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to delete document.'))
    } finally {
      setBusyDocId(null)
    }
  }

  const handleRetrievalTest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!testQuery.trim()) return
    setTestingRetrieval(true)
    setBannerError(null)
    try {
      const res = await ragApi.retrieveTest({
        query: testQuery.trim(),
        scope: testScope,
        specialty_id: typeof testSpecialtyId === 'number' ? testSpecialtyId : null,
        top_k: 5,
        include_below_threshold: true,
      })
      setRetrieveResult(res)
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Retrieval test failed.'))
    } finally {
      setTestingRetrieval(false)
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
      setBannerSuccess(`Callback request #${escalationId} resolved.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to resolve callback request.'))
    } finally {
      setResolvingEscId(null)
    }
  }

  const openEscCount = useMemo(
    () =>
      escalations.filter((e) => e.status.toLowerCase() !== 'resolved').length,
    [escalations]
  )

  const filteredEscalations = useMemo(() => {
    const q = escSearch.trim().toLowerCase()
    return escalations.filter((esc) => {
      const isResolved = esc.status.toLowerCase() === 'resolved'
      if (escStatusFilter === 'open' && isResolved) return false
      if (escStatusFilter === 'resolved' && !isResolved) return false
      if (!q) return true
      const haystack = [
        esc.patient_name || '',
        esc.reason || '',
        esc.status || '',
        esc.resolution_note || '',
        `#${esc.id}`,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [escalations, escSearch, escStatusFilter])

  const auditRoles = useMemo(
    () =>
      Array.from(new Set(auditLogs.map((l) => l.role).filter(Boolean))).sort(),
    [auditLogs]
  )
  const auditActions = useMemo(
    () =>
      Array.from(
        new Set(auditLogs.map((l) => l.action).filter(Boolean))
      ).sort(),
    [auditLogs]
  )
  const auditResources = useMemo(
    () =>
      Array.from(
        new Set(auditLogs.map((l) => l.resource).filter(Boolean))
      ).sort(),
    [auditLogs]
  )

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase()
    return auditLogs.filter((log) => {
      if (auditRoleFilter !== 'all' && log.role !== auditRoleFilter) return false
      if (auditActionFilter !== 'all' && log.action !== auditActionFilter)
        return false
      if (auditResourceFilter !== 'all' && log.resource !== auditResourceFilter)
        return false
      if (!q) return true
      const detailsStr =
        typeof log.details === 'string'
          ? log.details
          : log.details
            ? JSON.stringify(log.details)
            : ''
      const haystack = [
        log.actor || '',
        log.role || '',
        log.action || '',
        log.resource || '',
        detailsStr,
        log.entry_hash || '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [
    auditLogs,
    auditSearch,
    auditRoleFilter,
    auditActionFilter,
    auditResourceFilter,
  ])

  const hasActiveAuditFilters =
    Boolean(auditSearch.trim()) ||
    auditRoleFilter !== 'all' ||
    auditActionFilter !== 'all' ||
    auditResourceFilter !== 'all'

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
      id: 'escalations',
      label: 'Callback Requests',
      icon: PhoneForwarded,
      badge: openEscCount || undefined,
    },
    {
      id: 'audit',
      label: 'Audit Trail',
      icon: ShieldCheck,
    },
    {
      id: 'profile',
      label: 'My Profile',
      icon: UserIcon,
    },
  ]

  return (
    <AppShell
      user={profileUser}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLogout={onLogout}
      onRefresh={loadAll}
      isRefreshing={isRefreshing}
      pageTitle="Admin Dashboard"
      pageSubtitle="Manage doctors, clinic settings, patient care guides, and callback requests"
    >
      <PortalHeroBanner
        imageSrc="/images/clinic-interior.jpg"
        imageAlt="MediFront Clinic Operations Center"
        badge={settings.clinic_name}
        title="Clinic Operations Center"
        subtitle={`${overview.total_doctors} physicians · ${overview.indexed_knowledge_docs} published guides · ${overview.open_escalations} pending callbacks`}
        actions={
          <div className="flex flex-wrap gap-2">
            {activeTab !== 'doctors' && (
              <button
                type="button"
                onClick={() => setActiveTab('doctors')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-[#0F3D2E] transition hover:bg-slate-50"
              >
                <Stethoscope className="h-3.5 w-3.5" />
                Physicians
              </button>
            )}
            {activeTab !== 'escalations' && (
              <button
                type="button"
                onClick={() => setActiveTab('escalations')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <PhoneForwarded className="h-3.5 w-3.5" />
                Callback Requests
              </button>
            )}
            {activeTab !== 'audit' && (
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Audit Trail
              </button>
            )}
          </div>
        }
      />

      {liveAlert && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-5 py-3.5 text-sm text-rose-900">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <span className="font-bold">Urgent Patient Alert: </span>
              {liveAlert}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLiveAlert(null)}
            className="text-xs font-semibold text-rose-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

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
            <Users className="h-4 w-4 text-[#0F3D2E]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {overview.total_patients}
          </div>
          <div className="mt-1 text-xs text-slate-500">Registered MRNs</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Physicians</span>
            <Stethoscope className="h-4 w-4 text-[#0F3D2E]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {overview.total_doctors}
          </div>
          <div className="mt-1 text-xs text-slate-500">Clinic roster</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Today&apos;s Visits</span>
            <CalendarDays className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {overview.today_appointments}
          </div>
          <div className="mt-1 text-xs text-slate-500">Scheduled today</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Published Guides</span>
            <Database className="h-4 w-4 text-[#0F3D2E]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {overview.indexed_knowledge_docs}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active care resources</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Pending Callbacks</span>
            <PhoneForwarded className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {overview.open_escalations}
          </div>
          <div className="mt-1 text-xs text-slate-500">Awaiting staff follow-up</div>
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
                <dt className="text-slate-500">AI Match Sensitivity</dt>
                <dd className="font-mono font-semibold text-[#1B3B35]">
                  {settings.cosine_threshold}
                </dd>
              </div>
            </dl>
          </div>

          <div className="clinical-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Recent Activity
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className="text-xs font-semibold text-[#1B3B35] hover:underline"
              >
                View All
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
        <div className="space-y-5">
          <div className="clinical-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Physician Directory
                </h2>
                <p className="text-xs text-slate-500">
                  Add clinic physicians, verify PMC credentials, and manage active status
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <StatusBadge
                  label={`${doctors.length} Physicians`}
                  variant="slate"
                />
                <button
                  type="button"
                  onClick={() => setShowAddDoctor((prev) => !prev)}
                  className={showAddDoctor ? 'btn-secondary !px-3 !py-1.5 text-xs' : 'btn-primary !px-3 !py-1.5 text-xs'}
                >
                  {showAddDoctor ? (
                    <>
                      <X className="h-3.5 w-3.5" />
                      Cancel
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5" />
                      Add Physician
                    </>
                  )}
                </button>
              </div>
            </div>

            {showAddDoctor && (
              <form
                onSubmit={handleCreateDoctor}
                className="animate-notice-in border-b border-[#E2E8F0] bg-[#F7F8F7] p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Add New Clinic Physician
                    </h3>
                    <p className="text-xs text-slate-500">
                      Verified physicians are automatically displayed on the clinic landing page and booking list.
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Full Name <span className="font-bold text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newDoctorForm.full_name}
                      onChange={(e) =>
                        setNewDoctorForm({ ...newDoctorForm, full_name: e.target.value })
                      }
                      placeholder="Dr. Ahmed Raza"
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Email <span className="font-bold text-rose-600">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={newDoctorForm.email}
                      onChange={(e) =>
                        setNewDoctorForm({ ...newDoctorForm, email: e.target.value })
                      }
                      placeholder="dr.ahmed@medifront.ai"
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Initial Password <span className="font-bold text-rose-600">*</span>
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newDoctorForm.password}
                      onChange={(e) =>
                        setNewDoctorForm({ ...newDoctorForm, password: e.target.value })
                      }
                      placeholder="8+ chars, A-z, 0-9, symbol"
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Specialty <span className="font-bold text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newDoctorForm.specialty}
                      onChange={(e) =>
                        setNewDoctorForm({ ...newDoctorForm, specialty: e.target.value })
                      }
                      placeholder="Cardiology"
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      PMC License <span className="font-bold text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newDoctorForm.pmc_license}
                      onChange={(e) =>
                        setNewDoctorForm({ ...newDoctorForm, pmc_license: e.target.value })
                      }
                      placeholder="PMC-91024-P"
                      className="clinical-input font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Phone
                    </label>
                    <input
                      type="tel"
                      value={newDoctorForm.phone}
                      onChange={(e) =>
                        setNewDoctorForm({ ...newDoctorForm, phone: e.target.value })
                      }
                      placeholder="+92 300 0000000"
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Gender <span className="font-bold text-rose-600">*</span>
                    </label>
                    <select
                      required
                      value={newDoctorForm.gender}
                      onChange={(e) =>
                        setNewDoctorForm({ ...newDoctorForm, gender: e.target.value })
                      }
                      className="clinical-input"
                    >
                      <option value="">Select gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={newDoctorForm.is_verified}
                      onChange={(e) =>
                        setNewDoctorForm({ ...newDoctorForm, is_verified: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-slate-300 text-[#0F3D2E] focus:ring-[#0F3D2E]"
                    />
                    Verify PMC license immediately (show on landing page)
                  </label>
                  <button
                    type="submit"
                    disabled={creatingDoctor}
                    className="btn-primary !px-4 !py-2 text-xs"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {creatingDoctor ? 'Adding Physician...' : 'Save Physician'}
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2E8F0] bg-[#F7F8F7] text-xs font-semibold uppercase tracking-wider text-slate-500">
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
                              src={getDoctorPhoto(doc.doctor_id ?? idx + 1, {
                                avatarUrl: doc.avatar_url,
                                gender: doc.gender,
                                fullName: doc.full_name,
                              })}
                              alt={doc.full_name}
                              className="h-10 w-10 shrink-0 rounded-lg border border-[#E2E8F0] object-cover object-top"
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
                              <ShieldCheck className="h-3.5 w-3.5 text-[#0F3D2E]" />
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
                                  <ToggleRight className="h-4 w-4 text-[#0F3D2E]" />
                                  Deactivate
                                </>
                              ) : (
                                <>
                                  <ToggleLeft className="h-4 w-4 text-slate-500" />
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
              Configure scheduling windows, late arrival grace time, and AI
              answer matching sensitivity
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
                  AI Match Sensitivity (0–1)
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

      {/* TAB 4: KNOWLEDGE & RAG ENGINE */}
      {activeTab === 'knowledge' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Upload / Text Ingestion Form */}
            <div className="clinical-card p-6 lg:col-span-5">
              <div className="mb-4 flex items-center gap-2">
                <FilePlus2 className="h-4 w-4 text-[#1B3B35]" />
                <h2 className="text-base font-bold text-slate-900">
                  Add Knowledge Document
                </h2>
              </div>
              <p className="mb-4 text-xs text-slate-500">
                Upload <span className="font-semibold">.pdf, .docx, .txt</span>{' '}
                files or enter text directly. Documents under &ldquo;Doctor
                Care-Guideline&rdquo; require physician approval before appearing
                to patients.
              </p>

              <form onSubmit={handleCreateKnowledge} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Upload File (.pdf, .docx, .txt) — Optional
                  </label>
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-[#F4F7F6]/70 px-3.5 py-2.5 text-xs text-slate-600 transition hover:border-[#1B3B35]">
                    <span className="flex items-center gap-2 truncate">
                      <Upload className="h-4 w-4 shrink-0 text-[#1B3B35]" />
                      {kbFile ? kbFile.name : 'Choose PDF, DOCX, or TXT file...'}
                    </span>
                    {kbFile && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault()
                          setKbFile(null)
                        }}
                        className="text-[11px] font-semibold text-rose-600 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null
                        setKbFile(file)
                        if (file && !kbForm.title.trim()) {
                          setKbForm((prev) => ({
                            ...prev,
                            title: file.name.replace(/\.[^/.]+$/, ''),
                          }))
                        }
                      }}
                    />
                  </label>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Document Title {!kbFile && <span className="font-bold text-rose-600">*</span>}
                  </label>
                  <input
                    type="text"
                    required={!kbFile}
                    value={kbForm.title}
                    onChange={(e) =>
                      setKbForm({ ...kbForm, title: e.target.value })
                    }
                    placeholder="Hypertension Post-Care Protocol"
                    className="clinical-input"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Category <span className="font-bold text-rose-600">*</span>
                    </label>
                    <select
                      value={kbForm.category}
                      onChange={(e) =>
                        setKbForm({ ...kbForm, category: e.target.value })
                      }
                      className="clinical-input"
                    >
                      <option value="Clinic FAQ">Clinic FAQ</option>
                      <option value="Specialty Intake Protocol">
                        Specialty Intake Protocol
                      </option>
                      <option value="Accepted Insurance">
                        Accepted Insurance
                      </option>
                      <option value="Doctor Care-Guideline">
                        Doctor Care-Guideline
                      </option>
                      <option value="Clinic Policy">Clinic Policy</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Specialty Scope
                    </label>
                    <select
                      value={kbForm.specialty_id}
                      onChange={(e) =>
                        setKbForm({
                          ...kbForm,
                          specialty_id: e.target.value
                            ? Number(e.target.value)
                            : '',
                        })
                      }
                      className="clinical-input"
                    >
                      <option value="">Clinic-Wide (General)</option>
                      {specialties.map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Text / FAQ Content {!kbFile && <span className="font-bold text-rose-600">*</span>}
                  </label>
                  <textarea
                    rows={5}
                    required={!kbFile}
                    value={kbForm.content}
                    onChange={(e) =>
                      setKbForm({ ...kbForm, content: e.target.value })
                    }
                    placeholder={
                      kbFile
                        ? 'Optional override text (leave empty to extract directly from uploaded file)...'
                        : 'Enter clinic FAQs, intake protocols, accepted insurances, or care guidelines...'
                    }
                    className="clinical-input"
                  />
                </div>

                <button
                  type="submit"
                  disabled={creatingKb}
                  className="btn-primary w-full"
                >
                  <FilePlus2 className="h-4 w-4" />
                  {creatingKb
                    ? 'Chunking & Embedding...'
                    : kbFile
                      ? 'Upload & Index Document'
                      : 'Submit & Index Document'}
                </button>
              </form>
            </div>

            {/* Documents Lifecycle List */}
            <div className="clinical-card p-6 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Clinic Documents &amp; Care Guides
                  </h2>
                  <p className="text-xs text-slate-500">
                    {overview.indexed_chunks ?? 0} indexed sections · sensitivity{' '}
                    {settings.cosine_threshold}
                  </p>
                </div>
                <StatusBadge
                  label={`${knowledgeDocs.length} Documents`}
                  variant="slate"
                />
              </div>

              {editingDoc && (
                <form
                  onSubmit={handleUpdateKnowledge}
                  className="animate-notice-in mb-4 space-y-3 rounded-2xl border border-[#1B3B35]/30 bg-[#EEF4F2]/60 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1B3B35]">
                      Editing Document #{editingDoc.id} (Atomic Re-Index)
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingDoc(null)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      required
                      value={editingDoc.title}
                      onChange={(e) =>
                        setEditingDoc({ ...editingDoc, title: e.target.value })
                      }
                      className="clinical-input !py-1.5 text-xs"
                    />
                    <select
                      value={editingDoc.category}
                      onChange={(e) =>
                        setEditingDoc({
                          ...editingDoc,
                          category: e.target.value,
                        })
                      }
                      className="clinical-input !py-1.5 text-xs"
                    >
                      <option value="Clinic FAQ">Clinic FAQ</option>
                      <option value="Specialty Intake Protocol">
                        Specialty Intake Protocol
                      </option>
                      <option value="Accepted Insurance">
                        Accepted Insurance
                      </option>
                      <option value="Doctor Care-Guideline">
                        Doctor Care-Guideline
                      </option>
                      <option value="Clinic Policy">Clinic Policy</option>
                    </select>
                    <select
                      value={editingDoc.specialty_id}
                      onChange={(e) =>
                        setEditingDoc({
                          ...editingDoc,
                          specialty_id: e.target.value
                            ? Number(e.target.value)
                            : '',
                        })
                      }
                      className="clinical-input !py-1.5 text-xs"
                    >
                      <option value="">Clinic-Wide (General)</option>
                      {specialties.map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={editingDoc.content}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, content: e.target.value })
                    }
                    className="clinical-input text-xs"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingEditDoc}
                      className="btn-primary !px-3.5 !py-1.5 text-xs"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingEditDoc ? 'Re-indexing...' : 'Save & Re-index'}
                    </button>
                  </div>
                </form>
              )}

              {knowledgeDocs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No documents found in the knowledge base.
                </p>
              ) : (
                <div className="max-h-[540px] space-y-3 overflow-y-auto pr-1">
                  {knowledgeDocs.map((doc) => {
                    const docId = doc.doc_id ?? doc.id ?? 0
                    const lifecycle = doc.status || 'Indexed'
                    const lifecycleVariant =
                      lifecycle === 'Indexed'
                        ? 'emerald'
                        : lifecycle === 'Failed' || lifecycle === 'Rejected'
                          ? 'red'
                          : lifecycle === 'Archived'
                            ? 'slate'
                            : 'blue'
                    const busy = busyDocId === docId

                    return (
                      <div
                        key={docId}
                        className="rounded-2xl border border-[#E2E8F0] bg-[#F4F7F6]/60 p-4 transition duration-150 ease-out hover:border-[#1B3B35]/30 hover:bg-white"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {doc.title}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span>{doc.category}</span>
                              <span>·</span>
                              <span className="font-medium text-slate-700">
                                {doc.specialty_name || 'Clinic-Wide'}
                              </span>
                              <span>·</span>
                              <span>{doc.chunk_count ?? 0} chunks</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              label={lifecycle}
                              variant={lifecycleVariant}
                            />
                            <StatusBadge
                              label={
                                doc.is_approved
                                  ? 'Approved'
                                  : 'Awaiting Doctor Approval'
                              }
                              variant={doc.is_approved ? 'emerald' : 'amber'}
                            />
                          </div>
                        </div>

                        {doc.error_message && (
                          <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
                            {doc.error_message}
                          </div>
                        )}

                        {doc.content && (
                          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {doc.content}
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap justify-end gap-2">
                          {(lifecycle === 'Failed' || lifecycle === 'Rejected') && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRetryKnowledge(docId)}
                              className="btn-secondary !px-2.5 !py-1 text-xs"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Retry
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setEditingDoc({
                                id: docId,
                                title: doc.title,
                                category: doc.category,
                                specialty_id: doc.specialty_id ?? '',
                                content: doc.content,
                              })
                            }
                            className="btn-secondary !px-2.5 !py-1 text-xs"
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleDeleteKnowledge(docId, doc.title)
                            }
                            className="btn-secondary !px-2.5 !py-1 text-xs hover:border-[#EBD2D5] hover:text-[#8B2635]"
                          >
                            <Trash2 className="h-3 w-3" />
                            Archive
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Retrieval & Similarity Tester (SRDS Fig. 18) */}
          <div className="clinical-card p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-[#1B3B35]" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Knowledge Search Tester
                  </h2>
                  <p className="text-xs text-slate-500">
                    Test how patient questions match approved clinic documents (min score:{' '}
                    {settings.cosine_threshold})
                  </p>
                </div>
              </div>
              <StatusBadge
                label={`Min Score: ${settings.cosine_threshold}`}
                variant="emerald"
              />
            </div>

            <form
              onSubmit={handleRetrievalTest}
              className="grid gap-3 md:grid-cols-12"
            >
              <input
                type="text"
                required
                value={testQuery}
                onChange={(e) => setTestQuery(e.target.value)}
                placeholder="Ask a test question (e.g., What are your clinic hours? or When should I take Amlodipine?)"
                className="clinical-input md:col-span-6"
              />
              <select
                value={testScope}
                onChange={(e) =>
                  setTestScope(
                    e.target.value as
                      | 'clinic_general_voice'
                      | 'patient_post_care'
                  )
                }
                className="clinical-input md:col-span-2"
              >
                <option value="clinic_general_voice">
                  Clinic / Voice Scope
                </option>
                <option value="patient_post_care">Post-Care Scope</option>
              </select>
              <select
                value={testSpecialtyId}
                onChange={(e) =>
                  setTestSpecialtyId(
                    e.target.value ? Number(e.target.value) : ''
                  )
                }
                className="clinical-input md:col-span-2"
              >
                <option value="">All Specialties</option>
                {specialties.map((spec) => (
                  <option key={spec.id} value={spec.id}>
                    {spec.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={testingRetrieval}
                className="btn-primary md:col-span-2"
              >
                <Search className="h-4 w-4" />
                {testingRetrieval ? 'Searching...' : 'Test Retrieval'}
              </button>
            </form>

            {retrieveResult && (
              <div className="animate-notice-in mt-4 space-y-3">
                {retrieveResult.no_grounded_answer ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
                    No Grounded Answer Signal: Zero chunks met the{' '}
                    {retrieveResult.threshold} similarity threshold under{' '}
                    <span className="font-mono">{retrieveResult.scope}</span>{' '}
                    scope.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {retrieveResult.chunks.map((chunk) => (
                      <div
                        key={chunk.chunk_id}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs transition duration-150 ease-out hover:border-emerald-300"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            {chunk.title} · {chunk.category}
                            {chunk.specialty_name
                              ? ` (${chunk.specialty_name})`
                              : ''}
                          </span>
                          <StatusBadge
                            label={`score ${chunk.score.toFixed(2)}`}
                            variant="emerald"
                          />
                        </div>
                        <p className="mt-1.5 text-slate-700">
                          {chunk.chunk_text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {retrieveResult.excluded_chunks &&
                  retrieveResult.excluded_chunks.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowExcludedChunks((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 transition duration-150 hover:text-slate-800"
                        aria-expanded={showExcludedChunks}
                      >
                        <span>
                          Below Threshold (&lt; {retrieveResult.threshold}) —
                          Excluded ({retrieveResult.excluded_chunks.length})
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform duration-150 ease-out ${
                            showExcludedChunks ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      <div
                        className={`collapsible-grid ${
                          showExcludedChunks ? 'is-open' : ''
                        }`}
                      >
                        <div className="collapsible-inner space-y-2">
                          {retrieveResult.excluded_chunks.slice(0, 3).map((chunk) => (
                            <div
                              key={chunk.chunk_id}
                              className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 text-xs text-slate-600 transition duration-150 ease-out hover:border-amber-300"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-800">
                                  {chunk.title}
                                </span>
                                <StatusBadge
                                  label={`score ${chunk.score.toFixed(2)}`}
                                  variant="amber"
                                />
                              </div>
                              <p className="mt-1 line-clamp-2">{chunk.chunk_text}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: ESCALATIONS */}
      {activeTab === 'escalations' && (
        <div className="clinical-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <PhoneForwarded className="h-4 w-4 text-rose-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Patient Callback Requests
                </h2>
                <p className="text-xs text-slate-500">
                  Review and respond to patient callback requests and urgent symptom alerts
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge
                label={`${filteredEscalations.length} of ${escalations.length}`}
                variant="slate"
              />
              <StatusBadge
                label={`${openEscCount} Open`}
                variant={openEscCount > 0 ? 'red' : 'emerald'}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F4F7F6]/70 p-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={escSearch}
                onChange={(e) => setEscSearch(e.target.value)}
                placeholder="Search by patient email, reason, or note..."
                className="clinical-input !py-2 !pl-9 text-xs bg-white"
              />
            </div>
            <div className="flex items-center gap-1.5">
              {(['all', 'open', 'resolved'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setEscStatusFilter(statusKey)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                    escStatusFilter === statusKey
                      ? 'bg-[#1B3B35] text-white shadow-sm'
                      : 'border border-[#E2E8F0] bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {statusKey}
                </button>
              ))}
            </div>
            {(escSearch || escStatusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setEscSearch('')
                  setEscStatusFilter('all')
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>

          {filteredEscalations.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              {escalations.length === 0
                ? 'No callback requests found.'
                : 'No callback requests match your current search or status filter.'}
            </p>
          ) : (
            <div className="grid gap-3.5 md:grid-cols-2">
              {filteredEscalations.map((esc) => {
                const isResolved = esc.status.toLowerCase() === 'resolved'
                return (
                  <div
                    key={esc.id}
                    className="rounded-2xl border border-[#E2E8F0] bg-[#F4F7F6]/60 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {esc.patient_name || `Request #${esc.id}`}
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
      )}

      {/* TAB 6: AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <div className="clinical-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#1B3B35]" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Audit Trail
                </h2>
                <p className="text-xs text-slate-500">
                  Clinical and administrative activity records
                </p>
              </div>
            </div>
            <StatusBadge
              label={
                hasActiveAuditFilters
                  ? `${filteredAuditLogs.length} of ${auditLogs.length} Entries`
                  : `${auditLogs.length} Entries`
              }
              variant="emerald"
            />
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-3 border-b border-[#E2E8F0] bg-[#F4F7F6]/60 px-6 py-3.5">
            <div className="relative min-w-[230px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search actor, action, resource, or details..."
                className="clinical-input !py-2 !pl-9 text-xs bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Filter className="h-3.5 w-3.5 text-slate-400 hidden sm:block" />
              <select
                value={auditRoleFilter}
                onChange={(e) => setAuditRoleFilter(e.target.value)}
                aria-label="Filter by role"
                className="clinical-input !w-auto !py-2 text-xs bg-white"
              >
                <option value="all">All Roles</option>
                {auditRoles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>

              <select
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                aria-label="Filter by action"
                className="clinical-input !w-auto !py-2 text-xs bg-white"
              >
                <option value="all">All Actions</option>
                {auditActions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>

              <select
                value={auditResourceFilter}
                onChange={(e) => setAuditResourceFilter(e.target.value)}
                aria-label="Filter by resource"
                className="clinical-input !w-auto !py-2 text-xs bg-white"
              >
                <option value="all">All Resources</option>
                {auditResources.map((res) => (
                  <option key={res} value={res}>
                    {res}
                  </option>
                ))}
              </select>

              {hasActiveAuditFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setAuditSearch('')
                    setAuditRoleFilter('all')
                    setAuditActionFilter('all')
                    setAuditResourceFilter('all')
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Reset
                </button>
              )}
            </div>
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
                  <th className="px-5 py-3">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-8 text-center text-slate-500"
                    >
                      {auditLogs.length === 0
                        ? 'No audit log entries available.'
                        : 'No audit log entries match your search or selected filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map((log, idx) => (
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
                          {truncateHash(log.entry_hash, 12)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* TAB 7: MY PROFILE */}
      {activeTab === 'profile' && (
        <MyProfilePanel
          user={profileUser}
          onProfileUpdated={(updated) => setProfileUser(updated)}
        />
      )}
    </AppShell>
  )
}
