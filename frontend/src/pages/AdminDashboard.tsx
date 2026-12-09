import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FilePlus2,
  LayoutDashboard,
  PhoneForwarded,
  Settings,
  ShieldCheck,
  Stethoscope,
  User as UserIcon,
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
import { AuditTab } from '../components/admin/AuditTab'
import { CallbacksTab } from '../components/admin/CallbacksTab'
import { DoctorsTab } from '../components/admin/DoctorsTab'
import {
  AddKnowledgeTab,
  ViewKnowledgeTab,
} from '../components/admin/KnowledgeTab'
import { OverviewTab } from '../components/admin/OverviewTab'
import { SettingsTab } from '../components/admin/SettingsTab'
import type {
  AdminDoctorItem,
  AdminOverview,
  AdminStaffItem,
  AuditLogEntry,
  ClinicSettings,
  EscalationItem,
  RagKnowledgeDoc,
  RagRetrieveResponse,
  SpecialtyItem,
  User,
} from '../types'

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
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false)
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
  const [staffList, setStaffList] = useState<AdminStaffItem[]>([])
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

  // Add Medical Staff state
  const [showAddStaff, setShowAddStaff] = useState(false)
  const [creatingStaff, setCreatingStaff] = useState(false)
  const [newStaffForm, setNewStaffForm] = useState({
    full_name: '',
    email: '',
    password: '',
    phone: '',
    gender: '',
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

  // Edit Knowledge Doc & Filters state
  const [editingDoc, setEditingDoc] = useState<{
    id: number
    title: string
    category: string
    specialty_id: number | ''
    content: string
  } | null>(null)
  const [savingEditDoc, setSavingEditDoc] = useState(false)
  const [kbSearch, setKbSearch] = useState('')
  const [kbCategoryFilter, setKbCategoryFilter] = useState<string>('all')
  const [kbStatusFilter, setKbStatusFilter] = useState<string>('all')

  // Retrieval & Similarity Tester state
  const [testQuery, setTestQuery] = useState('')
  const [testScope, setTestScope] = useState<'clinic_general_voice' | 'patient_post_care'>('clinic_general_voice')
  const [testSpecialtyId, setTestSpecialtyId] = useState<number | ''>('')
  const [testingRetrieval, setTestingRetrieval] = useState(false)
  const [retrieveResult, setRetrieveResult] = useState<RagRetrieveResponse | null>(null)
  const [showExcludedChunks, setShowExcludedChunks] = useState(false)

  // Escalation resolve notes & filters
  const [resolutionNotes, setResolutionNotes] = useState<Record<number, string>>({})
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
    const [ovRes, docRes, staffRes, setRes, kbRes, specRes, escRes, logRes] =
      await Promise.allSettled([
        adminApi.getOverview(),
        adminApi.getDoctors(),
        adminApi.getStaff(),
        adminApi.getSettings(),
        ragApi.getKnowledge(),
        ragApi.getSpecialties(),
        adminApi.getEscalations(),
        adminApi.getAuditLogs(),
      ])

    if (ovRes.status === 'fulfilled') setOverview(ovRes.value)
    if (docRes.status === 'fulfilled') setDoctors(docRes.value)
    if (staffRes.status === 'fulfilled') setStaffList(staffRes.value)
    if (setRes.status === 'fulfilled') setSettings(setRes.value)
    if (kbRes.status === 'fulfilled') setKnowledgeDocs(kbRes.value)
    if (specRes.status === 'fulfilled') setSpecialties(specRes.value)
    if (escRes.status === 'fulfilled') setEscalations(escRes.value)
    if (logRes.status === 'fulfilled') setAuditLogs(logRes.value)

    const firstRejected = [
      ovRes,
      docRes,
      staffRes,
      setRes,
      kbRes,
      specRes,
      escRes,
      logRes,
    ].find((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (firstRejected) {
      setBannerError(
        extractErrorMessage(
          firstRejected.reason,
          'Unable to load some admin data from the server.'
        )
      )
    }
    setIsRefreshing(false)
    setHasLoadedOnce(true)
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

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreatingStaff(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      const created = await adminApi.createStaff({
        full_name: newStaffForm.full_name.trim(),
        email: newStaffForm.email.trim(),
        password: newStaffForm.password,
        phone: newStaffForm.phone.trim() || undefined,
        gender: newStaffForm.gender || undefined,
      })
      setBannerSuccess(
        `Added medical staff user ${created.full_name} (${created.email}).`
      )
      setNewStaffForm({
        full_name: '',
        email: '',
        password: '',
        phone: '',
        gender: '',
      })
      setShowAddStaff(false)
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to add medical staff user.')
      )
    } finally {
      setCreatingStaff(false)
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
      setBannerError(
        'Please attach a .pdf/.docx/.txt file or enter guideline text.'
      )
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
      setBannerError(
        extractErrorMessage(err, 'Failed to update knowledge document.')
      )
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
        setBannerError(
          `Retry finished with status ${retried.status}: ${retried.error_message || ''}`
        )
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
      setBannerError(
        extractErrorMessage(err, 'Failed to resolve callback request.')
      )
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

  const filteredKnowledgeDocs = useMemo(() => {
    const q = kbSearch.trim().toLowerCase()
    return knowledgeDocs.filter((doc) => {
      if (kbCategoryFilter !== 'all' && doc.category !== kbCategoryFilter) {
        return false
      }
      if (kbStatusFilter === 'approved' && !doc.is_approved) return false
      if (kbStatusFilter === 'pending_approval' && doc.is_approved) return false
      if (
        kbStatusFilter !== 'all' &&
        kbStatusFilter !== 'approved' &&
        kbStatusFilter !== 'pending_approval' &&
        (doc.status || 'Indexed') !== kbStatusFilter
      ) {
        return false
      }
      if (!q) return true
      const haystack = [
        doc.title || '',
        doc.category || '',
        doc.specialty_name || 'Clinic-Wide',
        doc.content || '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [knowledgeDocs, kbSearch, kbCategoryFilter, kbStatusFilter])

  const hasActiveAuditFilters =
    Boolean(auditSearch.trim()) ||
    auditRoleFilter !== 'all' ||
    auditActionFilter !== 'all' ||
    auditResourceFilter !== 'all'

  const navItems: NavItem[] = [
    {
      id: 'overview',
      label: 'Clinic overview',
      icon: LayoutDashboard,
      group: 'Overview',
    },
    {
      id: 'doctors',
      label: 'Physician directory',
      icon: Stethoscope,
      badge: doctors.length || undefined,
      group: 'Manage',
    },
    {
      id: 'settings',
      label: 'Clinic settings',
      icon: Settings,
      group: 'Manage',
    },
    {
      id: 'add-knowledge',
      label: 'Add knowledge',
      icon: FilePlus2,
      group: 'Knowledge',
    },
    {
      id: 'view-knowledge',
      label: 'View knowledge',
      icon: BookOpen,
      badge: knowledgeDocs.length || undefined,
      group: 'Knowledge',
    },
    {
      id: 'escalations',
      label: 'Callback requests',
      icon: PhoneForwarded,
      badge: openEscCount || undefined,
      group: 'Operations',
    },
    {
      id: 'audit',
      label: 'Audit trail',
      icon: ShieldCheck,
      group: 'Operations',
    },
    {
      id: 'profile',
      label: 'My profile',
      icon: UserIcon,
      group: 'Account',
    },
  ]

  const headerMeta: Record<string, { title: string; subtitle: string }> = {
    overview: {
      title: 'Clinic overview',
      subtitle: `${settings.clinic_name} · real-time operations, callbacks, and knowledge metrics`,
    },
    doctors: {
      title: 'Physician & staff directory',
      subtitle: 'Manage clinic physicians, PMC verification, and medical staff accounts',
    },
    settings: {
      title: 'Clinic settings',
      subtitle: 'Scheduling windows, arrival grace rules, and AI matching sensitivity',
    },
    'add-knowledge': {
      title: 'Add knowledge',
      subtitle: 'Upload clinic documents or write patient care guides for indexing',
    },
    'view-knowledge': {
      title: 'View knowledge',
      subtitle: 'Browse indexed documents, approval status, and retrieval similarity',
    },
    escalations: {
      title: 'Callback requests',
      subtitle: 'Review urgent patient alerts, triage risk, and callback resolution times',
    },
    audit: {
      title: 'Audit trail',
      subtitle: 'Chronological record of clinical and administrative activity',
    },
    profile: {
      title: 'My profile',
      subtitle: 'Account details and password settings',
    },
  }

  return (
    <AppShell
      user={profileUser}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLogout={onLogout}
      onRefresh={loadAll}
      isRefreshing={isRefreshing}
      pageTitle={headerMeta[activeTab]?.title ?? 'Admin dashboard'}
      pageSubtitle={headerMeta[activeTab]?.subtitle}
    >
      <div className="space-y-6">
        {liveAlert && (
          <div className="animate-toast-in flex items-center justify-between gap-3 rounded-[10px] border border-status-danger bg-status-danger px-4 py-3 text-sm font-medium text-surface">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>
                <strong className="font-semibold">Urgent patient alert: </strong>
                {liveAlert}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLiveAlert(null)}
              className="rounded-[6px] px-2 py-1 text-xs font-medium text-surface transition-colors duration-150 hover:bg-surface hover:text-status-danger"
            >
              Dismiss
            </button>
          </div>
        )}

        {bannerError && (
          <div className="animate-notice-in flex items-start gap-2.5 rounded-[6px] border border-status-danger bg-status-danger px-4 py-3 text-sm font-medium text-surface">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>{bannerError}</span>
          </div>
        )}

        {bannerSuccess && (() => {
          const isRemoval = /\b(cancel(?:led)?|archiv(?:ed)?|delet(?:ed)?|remov(?:ed)?)\b/i.test(bannerSuccess)
          return (
            <div
              className={`animate-notice-in flex items-start gap-2.5 rounded-[6px] border px-4 py-3 text-sm font-medium text-surface ${
                isRemoval
                  ? 'border-status-danger bg-status-danger'
                  : 'border-status-success bg-status-success'
              }`}
            >
              {isRemoval ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              )}
              <span>{bannerSuccess}</span>
            </div>
          )
        })()}

        {activeTab === 'overview' && (
          <OverviewTab
            overview={overview}
            escalations={escalations}
            auditLogs={auditLogs}
            knowledgeDocs={knowledgeDocs}
            isInitialLoading={!hasLoadedOnce && isRefreshing}
          />
        )}

        {activeTab === 'doctors' && (
          <DoctorsTab
            doctors={doctors}
            staffList={staffList}
            showAddDoctor={showAddDoctor}
            onToggleShowAddDoctor={() => setShowAddDoctor((prev) => !prev)}
            newDoctorForm={newDoctorForm}
            onNewDoctorFormChange={setNewDoctorForm}
            creatingDoctor={creatingDoctor}
            onCreateDoctor={handleCreateDoctor}
            showAddStaff={showAddStaff}
            onToggleShowAddStaff={() => setShowAddStaff((prev) => !prev)}
            newStaffForm={newStaffForm}
            onNewStaffFormChange={setNewStaffForm}
            creatingStaff={creatingStaff}
            onCreateStaff={handleCreateStaff}
            togglingId={togglingId}
            onVerifyDoctor={handleVerifyDoctor}
            onToggleActive={handleToggleActive}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            settings={settings}
            onSettingsChange={setSettings}
            savingSettings={savingSettings}
            onSaveSettings={handleSaveSettings}
          />
        )}

        {activeTab === 'add-knowledge' && (
          <AddKnowledgeTab
            kbForm={kbForm}
            onKbFormChange={setKbForm}
            kbFile={kbFile}
            onKbFileChange={setKbFile}
            specialties={specialties}
            creatingKb={creatingKb}
            knowledgeCount={knowledgeDocs.length}
            onSubmit={handleCreateKnowledge}
            onNavigateView={() => setActiveTab('view-knowledge')}
          />
        )}

        {activeTab === 'view-knowledge' && (
          <ViewKnowledgeTab
            knowledgeDocs={knowledgeDocs}
            filteredKnowledgeDocs={filteredKnowledgeDocs}
            specialties={specialties}
            settings={settings}
            kbSearch={kbSearch}
            onKbSearchChange={setKbSearch}
            kbCategoryFilter={kbCategoryFilter}
            onKbCategoryFilterChange={setKbCategoryFilter}
            kbStatusFilter={kbStatusFilter}
            onKbStatusFilterChange={setKbStatusFilter}
            editingDoc={editingDoc}
            onEditingDocChange={setEditingDoc}
            savingEditDoc={savingEditDoc}
            busyDocId={busyDocId}
            onUpdateKnowledge={handleUpdateKnowledge}
            onRetryKnowledge={handleRetryKnowledge}
            onDeleteKnowledge={handleDeleteKnowledge}
            onNavigateAdd={() => setActiveTab('add-knowledge')}
            testQuery={testQuery}
            onTestQueryChange={setTestQuery}
            testScope={testScope}
            onTestScopeChange={setTestScope}
            testSpecialtyId={testSpecialtyId}
            onTestSpecialtyIdChange={setTestSpecialtyId}
            testingRetrieval={testingRetrieval}
            retrieveResult={retrieveResult}
            showExcludedChunks={showExcludedChunks}
            onToggleExcludedChunks={() => setShowExcludedChunks((prev) => !prev)}
            onRetrievalTest={handleRetrievalTest}
          />
        )}

        {activeTab === 'escalations' && (
          <CallbacksTab
            escalations={escalations}
            filteredEscalations={filteredEscalations}
            openEscCount={openEscCount}
            escSearch={escSearch}
            onEscSearchChange={setEscSearch}
            escStatusFilter={escStatusFilter}
            onEscStatusFilterChange={setEscStatusFilter}
            resolutionNotes={resolutionNotes}
            onResolutionNoteChange={(id, note) =>
              setResolutionNotes((prev) => ({ ...prev, [id]: note }))
            }
            resolvingEscId={resolvingEscId}
            onResolveEscalation={handleResolveEscalation}
          />
        )}

        {activeTab === 'audit' && (
          <AuditTab
            auditLogs={auditLogs}
            filteredAuditLogs={filteredAuditLogs}
            auditRoles={auditRoles}
            auditActions={auditActions}
            auditResources={auditResources}
            auditSearch={auditSearch}
            onAuditSearchChange={setAuditSearch}
            auditRoleFilter={auditRoleFilter}
            onAuditRoleFilterChange={setAuditRoleFilter}
            auditActionFilter={auditActionFilter}
            onAuditActionFilterChange={setAuditActionFilter}
            auditResourceFilter={auditResourceFilter}
            onAuditResourceFilterChange={setAuditResourceFilter}
            hasActiveAuditFilters={hasActiveAuditFilters}
            onResetFilters={() => {
              setAuditSearch('')
              setAuditRoleFilter('all')
              setAuditActionFilter('all')
              setAuditResourceFilter('all')
            }}
          />
        )}

        {activeTab === 'profile' && (
          <MyProfilePanel
            user={profileUser}
            onProfileUpdated={(updated) => setProfileUser(updated)}
          />
        )}
      </div>
    </AppShell>
  )
}
