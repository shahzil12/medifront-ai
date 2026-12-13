import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FilePlus2,
  HeartPulse,
  Pencil,
  PhoneForwarded,
  RotateCcw,
  ShieldAlert,
  Stethoscope,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react'
import {
  TOKEN_STORAGE_KEY,
  adminApi,
  clinicalApi,
  extractErrorMessage,
  getAlertsWebSocketUrl,
  ragApi,
} from '../api/client'
import { AppShell, type NavItem } from '../components/AppShell'
import { MyProfilePanel } from '../components/MyProfilePanel'
import { PortalHeroBanner } from '../components/PortalHeroBanner'
import { CountUpNumber } from '../components/Reveal'
import { SelectMenu } from '../components/SelectMenu'
import { StatusBadge } from '../components/StatusBadge'
import type {
  CreateVitalsPayload,
  EscalationItem,
  RagKnowledgeDoc,
  SpecialtyItem,
  StaffAppointmentItem,
  StaffPatientItem,
  User,
} from '../types'
import { formatDateTime } from '../utils/format'

interface StaffPortalProps {
  user: User
  onLogout: () => void
}

const INITIAL_VITALS_FORM = {
  bp_sys: '120',
  bp_dia: '80',
  heart_rate: '74',
  temp: '36.8',
  spo2: '98',
  weight: '',
  height: '',
  notes: '',
}

export const StaffPortal: React.FC<StaffPortalProps> = ({
  user,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<string>('appointments')
  const [profileUser, setProfileUser] = useState<User>(user)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [bannerError, setBannerError] = useState<string | null>(null)
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null)
  const [liveAlert, setLiveAlert] = useState<string | null>(null)

  // Appointments & Patients
  const [appointments, setAppointments] = useState<StaffAppointmentItem[]>([])
  const [patients, setPatients] = useState<StaffPatientItem[]>([])
  const [apptSearch, setApptSearch] = useState('')
  const [apptStatusFilter, setApptStatusFilter] = useState<string>('all')

  // Vitals Form
  const [selectedPatientId, setSelectedPatientId] = useState<number | ''>('')
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<number | ''>('')
  const [vitalsForm, setVitalsForm] = useState(INITIAL_VITALS_FORM)
  const [savingVitals, setSavingVitals] = useState(false)

  // Escalations / Callbacks
  const [escalations, setEscalations] = useState<EscalationItem[]>([])
  const [resolutionNotes, setResolutionNotes] = useState<Record<number, string>>({})
  const [resolvingEscId, setResolvingEscId] = useState<number | null>(null)

  // Knowledge Base (FR-ADM-03a/b)
  const [knowledgeDocs, setKnowledgeDocs] = useState<RagKnowledgeDoc[]>([])
  const [specialties, setSpecialties] = useState<SpecialtyItem[]>([])
  const [kbForm, setKbForm] = useState({
    title: '',
    category: 'Doctor Care-Guideline',
    specialty_id: '' as number | '',
    content: '',
  })
  const [kbFile, setKbFile] = useState<File | null>(null)
  const [creatingKb, setCreatingKb] = useState(false)
  const [busyDocId, setBusyDocId] = useState<number | null>(null)
  const [editingDoc, setEditingDoc] = useState<{
    id: number
    title: string
    category: string
    specialty_id: number | ''
    content: string
  } | null>(null)
  const [savingEditDoc, setSavingEditDoc] = useState(false)

  const loadAll = useCallback(async () => {
    setIsRefreshing(true)
    setBannerError(null)
    const [overviewRes, escRes, kbRes, specRes] = await Promise.allSettled([
      clinicalApi.getStaffOverview(),
      adminApi.getEscalations(),
      ragApi.getKnowledge(),
      ragApi.getSpecialties(),
    ])

    const errors: string[] = []
    if (overviewRes.status === 'fulfilled') {
      setAppointments(overviewRes.value.appointments ?? [])
      setPatients(overviewRes.value.patients ?? [])
    } else {
      errors.push(
        extractErrorMessage(overviewRes.reason, 'Failed to load staff overview.')
      )
    }

    if (escRes.status === 'fulfilled') {
      setEscalations(escRes.value)
    } else {
      errors.push(extractErrorMessage(escRes.reason, 'Failed to load callbacks.'))
    }

    if (kbRes.status === 'fulfilled') {
      setKnowledgeDocs(kbRes.value)
    } else {
      errors.push(extractErrorMessage(kbRes.reason, 'Failed to load knowledge base.'))
    }

    if (specRes.status === 'fulfilled') {
      setSpecialties(specRes.value)
    }

    if (errors.length > 0) setBannerError(errors[0])
    setIsRefreshing(false)
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  // Real-time escalation WebSocket feed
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
            `[${data.risk_level ?? 'Medium'} Risk] ${data.patient_email ?? 'Patient'}${data.mrn ? ` (${data.mrn})` : ''}: ${data.summary ?? 'Callback requested'}`
          )
          void loadAll()
        }
      } catch {
        // ignore malformed frames
      }
    }
    return () => ws.close()
  }, [loadAll])

  const selectedPatient = useMemo(
    () => patients.find((p) => p.patient_id === selectedPatientId) ?? null,
    [patients, selectedPatientId]
  )

  const patientAppointments = useMemo(() => {
    if (typeof selectedPatientId !== 'number') return []
    return appointments.filter(
      (a) => a.patient_id === selectedPatientId && a.status !== 'Cancelled'
    )
  }, [appointments, selectedPatientId])

  const filteredAppointments = useMemo(() => {
    const q = apptSearch.trim().toLowerCase()
    return appointments.filter((a) => {
      if (
        apptStatusFilter !== 'all' &&
        a.status.toLowerCase() !== apptStatusFilter.toLowerCase()
      ) {
        return false
      }
      if (!q) return true
      const hay = [
        a.patient_name || '',
        a.mrn || '',
        a.doctor_name || '',
        a.specialty || '',
        a.reason || '',
      ]
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [appointments, apptSearch, apptStatusFilter])

  const pendingCount = useMemo(
    () => appointments.filter((a) => a.status === 'Pending').length,
    [appointments]
  )
  const confirmedCount = useMemo(
    () => appointments.filter((a) => a.status === 'Confirmed').length,
    [appointments]
  )
  const openEscalations = useMemo(
    () => escalations.filter((e) => e.status.toLowerCase() !== 'resolved'),
    [escalations]
  )

  const handleOpenVitalsForAppointment = (appt: StaffAppointmentItem) => {
    setSelectedPatientId(appt.patient_id)
    setSelectedAppointmentId(appt.appointment_id ?? appt.id)
    setActiveTab('vitals')
    setBannerError(null)
    setBannerSuccess(null)
  }

  const handleRecordVitals = async (e: React.FormEvent) => {
    e.preventDefault()
    if (typeof selectedPatientId !== 'number') {
      setBannerError('Please select a patient first.')
      return
    }
    setSavingVitals(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      const payload: CreateVitalsPayload = {
        patient_id: selectedPatientId,
        appointment_id:
          typeof selectedAppointmentId === 'number'
            ? selectedAppointmentId
            : undefined,
        bp_sys: Number(vitalsForm.bp_sys),
        bp_dia: Number(vitalsForm.bp_dia),
        heart_rate: Number(vitalsForm.heart_rate),
        temp: Number(vitalsForm.temp),
        spo2: Number(vitalsForm.spo2),
        weight: vitalsForm.weight ? Number(vitalsForm.weight) : undefined,
        height: vitalsForm.height ? Number(vitalsForm.height) : undefined,
        notes: vitalsForm.notes.trim() || undefined,
      }
      await clinicalApi.recordVitals(payload)
      setBannerSuccess(
        `Vitals recorded for ${selectedPatient?.full_name || `Patient #${selectedPatientId}`}. Physicians can now review these vitals in the EHR Viewer.`
      )
      setVitalsForm({ ...INITIAL_VITALS_FORM, notes: '' })
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to record patient vitals.'))
    } finally {
      setSavingVitals(false)
    }
  }

  const handleResolveEscalation = async (escalationId: number) => {
    const note = (resolutionNotes[escalationId] || '').trim()
    if (!note) {
      setBannerError('Please enter a clinical/callback resolution note.')
      return
    }
    setResolvingEscId(escalationId)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await adminApi.resolveEscalation(escalationId, note)
      setBannerSuccess(`Callback case #${escalationId} marked resolved.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to resolve callback case.'))
    } finally {
      setResolvingEscId(null)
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
          created.message || 'Document added and indexed to the knowledge base.'
        )
      }
      setKbForm({
        title: '',
        category: 'Doctor Care-Guideline',
        specialty_id: '',
        content: '',
      })
      setKbFile(null)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to add knowledge document.'))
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
          typeof editingDoc.specialty_id === 'number' ? editingDoc.specialty_id : 0,
        content: editingDoc.content.trim(),
      })
      setBannerSuccess(`Document "${editingDoc.title}" re-indexed successfully.`)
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
    try {
      const retried = await ragApi.retryKnowledge(docId)
      setBannerSuccess(`Document #${docId} status: ${retried.status}.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Retry failed.'))
    } finally {
      setBusyDocId(null)
    }
  }

  const handleDeleteKnowledge = async (docId: number, title: string) => {
    setBusyDocId(docId)
    setBannerError(null)
    try {
      await ragApi.deleteKnowledge(docId)
      setBannerSuccess(`Archived "${title}" from the knowledge base.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to archive document.'))
    } finally {
      setBusyDocId(null)
    }
  }

  const navItems: NavItem[] = [
    {
      id: 'appointments',
      label: 'Appointments',
      icon: Calendar,
      badge: pendingCount || undefined,
    },
    { id: 'vitals', label: 'Record Vitals', icon: HeartPulse },
    {
      id: 'escalations',
      label: 'Callbacks & Alerts',
      icon: PhoneForwarded,
      badge: openEscalations.length || undefined,
    },
    { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
    { id: 'profile', label: 'My Profile', icon: UserIcon },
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
      pageTitle="Medical Staff Portal"
      pageSubtitle="Patient vitals intake, clinic appointments overview, callback resolution, and knowledge operations"
    >
      {liveAlert && (
        <div className="animate-toast-in mb-5 flex items-center justify-between gap-3 rounded-[10px] border border-status-danger bg-status-danger px-5 py-3.5 text-sm font-medium text-surface">
          <div className="flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.5} />
            <div>
              <span className="font-semibold">Real-Time Clinic Alert: </span>
              {liveAlert}
            </div>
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
        <div className="animate-notice-in mb-5 flex items-start gap-2.5 rounded-[6px] border border-status-danger bg-status-danger px-4 py-3 text-sm font-medium text-surface">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>{bannerError}</span>
        </div>
      )}

      {bannerSuccess && (() => {
        const isRemoval = /\b(cancel(?:led)?|archiv(?:ed)?|delet(?:ed)?|remov(?:ed)?)\b/i.test(bannerSuccess)
        return (
          <div
            className={`animate-notice-in mb-5 flex items-start gap-2.5 rounded-[6px] border px-4 py-3 text-sm font-medium text-surface ${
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

      {/* TAB 1: APPOINTMENTS OVERVIEW (Welcome banner & overview cards belong only here) */}
      {activeTab === 'appointments' && (
        <div className="space-y-6">
          <PortalHeroBanner
            imageSrc="/images/hero-stethoscope.jpg"
            imageAlt="MediFront Clinical Stethoscope"
            badge="Medical Staff · Triage & Reception"
            title={`Welcome, ${profileUser.full_name}`}
            subtitle={`${appointments.length} total appointments · ${pendingCount} awaiting doctor confirmation · ${openEscalations.length} open callbacks`}
            actions={
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('vitals')}
                  className="btn-primary border border-white/35 !px-4 !py-2 text-xs"
                >
                  <HeartPulse className="h-4 w-4" strokeWidth={1.5} />
                  Add Patient Vitals
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('escalations')}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-brand bg-surface px-4 py-2 text-xs font-semibold text-brand transition-colors duration-150 hover:bg-tint active:scale-[0.98]"
                >
                  <PhoneForwarded className="h-4 w-4" strokeWidth={1.5} />
                  Callbacks &amp; Alerts
                </button>
              </div>
            }
          />

          {/* KPI Strip */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <button
              type="button"
              onClick={() => setApptStatusFilter('all')}
              className={`clinical-card p-5 text-left transition-colors ${
                apptStatusFilter === 'all' ? 'border-brand ring-1 ring-brand/20' : ''
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-muted">
                <span>All Appointments</span>
                <Calendar className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
              </div>
              <div className="mt-2 text-2xl font-semibold text-ink">
                <CountUpNumber value={appointments.length} />
              </div>
              <div className="mt-1 text-xs text-muted">Across clinic physicians</div>
            </button>

            <button
              type="button"
              onClick={() => setApptStatusFilter(apptStatusFilter === 'Pending' ? 'all' : 'Pending')}
              className={`clinical-card p-5 text-left transition-colors ${
                apptStatusFilter === 'Pending' ? 'border-status-warning ring-1 ring-status-warning/30' : ''
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-muted">
                <span>Pending Confirmation</span>
                <ClipboardCheck className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
              </div>
              <div className="mt-2 text-2xl font-semibold text-status-warning">
                <CountUpNumber value={pendingCount} />
              </div>
              <div className="mt-1 text-xs text-muted">Click to view awaiting doctor approval</div>
            </button>

            <button
              type="button"
              onClick={() => setApptStatusFilter(apptStatusFilter === 'Confirmed' ? 'all' : 'Confirmed')}
              className={`clinical-card p-5 text-left transition-colors ${
                apptStatusFilter === 'Confirmed' ? 'border-brand ring-1 ring-brand/20' : ''
              }`}
            >
              <div className="flex items-center justify-between text-xs font-medium text-muted">
                <span>Confirmed Visits</span>
                <Stethoscope className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
              </div>
              <div className="mt-2 text-2xl font-semibold text-brand">
                <CountUpNumber value={confirmedCount} />
              </div>
              <div className="mt-1 text-xs text-muted">Approved by physician</div>
            </button>

            <div className="clinical-card p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted">
                <span>Open Callbacks</span>
                <PhoneForwarded className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
              </div>
              <div className="mt-2 text-2xl font-semibold text-ink">
                <CountUpNumber value={openEscalations.length} />
              </div>
              <div className="mt-1 text-xs text-muted">Staff triage queue</div>
            </div>
          </div>

          <div className="clinical-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Clinic Appointments Directory
              </h2>
              <p className="text-xs text-muted">
                View scheduled visits across physicians and launch intake vitals recording
              </p>
            </div>
            <StatusBadge
              label={`${filteredAppointments.length} Shown`}
              variant="slate"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 border-b border-line bg-tint-soft px-6 py-3">
            <input
              type="text"
              value={apptSearch}
              onChange={(e) => setApptSearch(e.target.value)}
              placeholder="Search patient, MRN, doctor, or reason..."
              className="clinical-input !py-2 text-xs sm:max-w-xs"
            />
            <SelectMenu
              value={apptStatusFilter}
              onChange={(e) => setApptStatusFilter(e.target.value)}
              aria-label="Filter appointments by status"
              className="clinical-input !w-auto !py-2 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Cancelled">Cancelled</option>
            </SelectMenu>
          </div>

          {filteredAppointments.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted">
              No appointments match the current filter.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {filteredAppointments.map((appt) => (
                <div
                  key={appt.appointment_id}
                  className="flex flex-col gap-4 p-5 transition-colors duration-150 hover:bg-tint-soft lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">
                        {appt.patient_name}
                      </span>
                      {appt.mrn && (
                        <span className="rounded-[6px] border border-line bg-tint-soft px-2 py-0.5 font-mono text-xs font-medium text-muted">
                          {appt.mrn}
                        </span>
                      )}
                      <StatusBadge label={appt.status} />
                      {appt.consultation_completed && (
                        <StatusBadge label="Visit Completed" variant="emerald" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                      <span className="font-medium text-ink">
                        {appt.doctor_name}
                        {appt.specialty ? ` · ${appt.specialty}` : ''}
                      </span>
                      <span>{formatDateTime(appt.slot_start)}</span>
                      {appt.reason && <span>Reason: {appt.reason}</span>}
                    </div>
                    {appt.latest_vitals ? (
                      <div className="inline-flex flex-wrap items-center gap-2.5 rounded-[6px] border border-line bg-tint px-3 py-1 text-xs text-ink">
                        <Activity className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
                        <span>
                          Latest Vitals: BP {appt.latest_vitals.bp_sys}/{appt.latest_vitals.bp_dia} · HR {appt.latest_vitals.heart_rate} · Temp {appt.latest_vitals.temp}°C · SpO2 {appt.latest_vitals.spo2}%{appt.latest_vitals.weight ? ` · Wt ${appt.latest_vitals.weight} kg` : ``}{appt.latest_vitals.height ? ` · Ht ${appt.latest_vitals.height} cm` : ``}
                        </span>
                      </div>
                    ) : (
                      <span className="inline-block text-xs text-status-warning">
                        No vitals recorded yet
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenVitalsForAppointment(appt)}
                      className="btn-primary !px-3.5 !py-2 text-xs"
                    >
                      <HeartPulse className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Record Vitals
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </div>
      )}

      {/* TAB 2: RECORD PATIENT VITALS (STAFF INTAKE) */}
      {activeTab === 'vitals' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Patient Selection & Recent Vitals */}
          <div className="clinical-card space-y-5 p-6 lg:col-span-5">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Select Patient
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Choose a patient to review prior measurements and log fresh intake vitals
              </p>
            </div>

            <div>
              <label className="clinical-label">
                Patient <span className="text-status-danger">*</span>
              </label>
              <SelectMenu
                value={selectedPatientId}
                onChange={(e) => {
                  const pid = e.target.value ? Number(e.target.value) : ''
                  setSelectedPatientId(pid)
                  setSelectedAppointmentId('')
                }}
                className="clinical-input"
              >
                <option value="">-- Select patient --</option>
                {patients.map((p) => (
                  <option key={p.patient_id} value={p.patient_id}>
                    {p.full_name} ({p.mrn})
                  </option>
                ))}
              </SelectMenu>
            </div>

            {selectedPatient && (
              <>
                <div className="space-y-2 rounded-[10px] border border-line bg-tint-soft p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-ink">
                      {selectedPatient.full_name}
                    </span>
                    <span className="font-mono text-xs font-medium text-brand">
                      {selectedPatient.mrn}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-muted">
                    <span>Blood Group: {selectedPatient.blood_group || '—'}</span>
                    <span>·</span>
                    <span>Gender: {selectedPatient.gender || '—'}</span>
                    {selectedPatient.phone && (
                      <>
                        <span>·</span>
                        <span>{selectedPatient.phone}</span>
                      </>
                    )}
                  </div>
                  {selectedPatient.allergies && (
                    <div className="inline-flex items-center gap-1.5 rounded-[6px] border border-status-danger bg-status-danger px-2.5 py-1 text-xs font-semibold text-surface">
                      <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Allergies: {selectedPatient.allergies}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-2 text-xs font-medium text-muted">
                    Recent Recorded Vitals
                  </div>
                  {selectedPatient.vitals_history &&
                  selectedPatient.vitals_history.length > 0 ? (
                    <div className="space-y-2">
                      {selectedPatient.vitals_history.slice(0, 4).map((v, i) => (
                        <div
                          key={v.id ?? i}
                          className="space-y-1 rounded-[10px] border border-line p-3 text-xs"
                        >
                          <div className="flex items-center justify-between font-medium text-ink">
                            <span>
                              BP {v.bp_sys}/{v.bp_dia} · HR {v.heart_rate} · {v.temp}°C · SpO2 {v.spo2}%{v.weight ? ` · Wt ${v.weight} kg` : ``}{v.height ? ` · Ht ${v.height} cm` : ``}
                            </span>
                          </div>
                          <div className="text-xs text-muted">
                            {v.recorded_by_name || 'Staff'} · {formatDateTime(v.recorded_at)}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted">
                      No vitals recorded yet for this patient.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Add Vitals Form */}
          <div className="clinical-card p-6 lg:col-span-7">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                  Add Patient Vital Signs
                </h2>
                <p className="text-xs text-muted">
                  Recorded vitals become immediately visible (read-only) to the treating physician and patient
                </p>
              </div>
              <StatusBadge label="Staff Intake" variant="emerald" />
            </div>

            <form onSubmit={handleRecordVitals} className="space-y-4">
              <div>
                <label className="clinical-label">
                  Link to Appointment (Optional)
                </label>
                <SelectMenu
                  value={selectedAppointmentId}
                  onChange={(e) =>
                    setSelectedAppointmentId(
                      e.target.value ? Number(e.target.value) : ''
                    )
                  }
                  disabled={typeof selectedPatientId !== 'number'}
                  className="clinical-input"
                >
                  <option value="">General Vitals Entry (No specific slot)</option>
                  {patientAppointments.map((a) => (
                    <option key={a.appointment_id} value={a.appointment_id}>
                      #{a.appointment_id} · {formatDateTime(a.slot_start)} · {a.doctor_name} ({a.status})
                    </option>
                  ))}
                </SelectMenu>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="clinical-label">
                    BP Systolic (mmHg) <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={40}
                    max={300}
                    value={vitalsForm.bp_sys}
                    onChange={(e) =>
                      setVitalsForm({ ...vitalsForm, bp_sys: e.target.value })
                    }
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="clinical-label">
                    BP Diastolic (mmHg) <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={20}
                    max={200}
                    value={vitalsForm.bp_dia}
                    onChange={(e) =>
                      setVitalsForm({ ...vitalsForm, bp_dia: e.target.value })
                    }
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="clinical-label">
                    Heart Rate (bpm) <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={20}
                    max={250}
                    value={vitalsForm.heart_rate}
                    onChange={(e) =>
                      setVitalsForm({ ...vitalsForm, heart_rate: e.target.value })
                    }
                    className="clinical-input"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-4">
                <div>
                  <label className="clinical-label">
                    Temp (°C) <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    min={30}
                    max={45}
                    value={vitalsForm.temp}
                    onChange={(e) =>
                      setVitalsForm({ ...vitalsForm, temp: e.target.value })
                    }
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="clinical-label">
                    SpO2 (%) <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="number"
                    required
                    min={50}
                    max={100}
                    value={vitalsForm.spo2}
                    onChange={(e) =>
                      setVitalsForm({ ...vitalsForm, spo2: e.target.value })
                    }
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="clinical-label">
                    Weight (kg)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={1}
                    max={400}
                    value={vitalsForm.weight}
                    onChange={(e) =>
                      setVitalsForm({ ...vitalsForm, weight: e.target.value })
                    }
                    placeholder="Optional"
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="clinical-label">
                    Height (cm)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={30}
                    max={260}
                    value={vitalsForm.height}
                    onChange={(e) =>
                      setVitalsForm({ ...vitalsForm, height: e.target.value })
                    }
                    placeholder="Optional"
                    className="clinical-input"
                  />
                </div>
              </div>

              <div>
                <label className="clinical-label">
                  Intake Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={vitalsForm.notes}
                  onChange={(e) =>
                    setVitalsForm({ ...vitalsForm, notes: e.target.value })
                  }
                  placeholder="Optional triage observation for physician (e.g., patient reports dizziness when standing)..."
                  className="clinical-input"
                />
              </div>

              <div className="rounded-[6px] border border-line bg-tint px-4 py-2.5 text-xs text-muted">
                Clinical scope note: Medical Staff records patient vitals only. Diagnoses, prescriptions, and post-care instructions are authored exclusively by verified physicians.
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingVitals || typeof selectedPatientId !== 'number'}
                  className="btn-primary"
                >
                  <HeartPulse className="h-4 w-4" strokeWidth={1.5} />
                  {savingVitals ? 'Saving Vitals...' : 'Save Patient Vitals'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: CALLBACKS & ESCALATIONS */}
      {activeTab === 'escalations' && (
        <div className="clinical-card p-6">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PhoneForwarded className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Patient Callbacks &amp; Escalation Cases
              </h2>
            </div>
            <StatusBadge
              label={`${openEscalations.length} Open`}
              variant={openEscalations.length > 0 ? 'red' : 'emerald'}
            />
          </div>

          {escalations.length === 0 ? (
            <div className="rounded-[10px] border border-dashed border-line p-8 text-center text-xs text-muted">
              No callback or emergency escalation cases on record.
            </div>
          ) : (
            <div className="space-y-3">
              {escalations.map((esc) => {
                const isResolved = esc.status.toLowerCase() === 'resolved'
                return (
                  <div
                    key={esc.id}
                    className="space-y-2.5 rounded-[10px] border border-line bg-tint-soft p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-ink">
                          {esc.patient_name || 'Patient'}
                        </span>
                        {esc.mrn && (
                          <span className="font-mono text-xs text-muted">
                            {esc.mrn}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {esc.risk_level && (
                          <StatusBadge
                            label={`${esc.risk_level} Risk`}
                            variant={
                              esc.risk_level === 'High'
                                ? 'red'
                                : esc.risk_level === 'Medium'
                                  ? 'amber'
                                  : 'slate'
                            }
                          />
                        )}
                        <StatusBadge label={esc.status} />
                      </div>
                    </div>
                    <p className="text-xs text-ink">{esc.reason}</p>
                    {esc.created_at && (
                      <div className="text-xs text-muted">
                        Raised: {formatDateTime(esc.created_at)}
                      </div>
                    )}
                    {isResolved ? (
                      <div className="rounded-[6px] border border-line bg-tint px-3 py-2 text-xs text-ink">
                        <span className="font-semibold text-brand">Resolution Note: </span>
                        {esc.resolution_note || 'Resolved'}
                      </div>
                    ) : (
                      <div className="flex gap-2 pt-1">
                        <input
                          type="text"
                          value={resolutionNotes[esc.id] || ''}
                          onChange={(e) =>
                            setResolutionNotes((prev) => ({
                              ...prev,
                              [esc.id]: e.target.value,
                            }))
                          }
                          placeholder="Enter callback/triage resolution note..."
                          className="clinical-input !py-2 text-xs"
                        />
                        <button
                          type="button"
                          disabled={resolvingEscId === esc.id}
                          onClick={() => handleResolveEscalation(esc.id)}
                          className="btn-primary shrink-0 !px-3.5 !py-2 text-xs"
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

      {/* TAB 4: KNOWLEDGE BASE */}
      {activeTab === 'knowledge' && (
        <div className="space-y-6">
          <div className="clinical-card p-6">
            <div className="mb-3 flex items-center gap-2">
              <FilePlus2 className="h-4 w-4 text-brand" strokeWidth={1.5} />
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Add Knowledge Document
              </h2>
            </div>
            <p className="mb-4 text-xs text-muted">
              Upload <span className="font-semibold">.pdf, .docx, .txt</span> or paste clinic FAQs, policies, or care guidelines. All staff-submitted documents await physician approval.
            </p>

            <form onSubmit={handleCreateKnowledge} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="clinical-label">
                    Upload File (.pdf, .docx, .txt) — Optional
                  </label>
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-[6px] border border-dashed border-line bg-tint-soft px-3.5 py-2.5 text-xs text-muted transition-colors duration-150 hover:border-accent">
                    <span className="flex items-center gap-2 truncate">
                      <Upload className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                      {kbFile ? kbFile.name : 'Choose PDF, DOCX, or TXT file...'}
                    </span>
                    {kbFile && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault()
                          setKbFile(null)
                        }}
                        className="rounded-[6px] px-2 py-0.5 text-xs font-medium text-status-danger transition-colors duration-150 hover:bg-status-danger hover:text-surface"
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
                  <label className="clinical-label">
                    Document Title {!kbFile && <span className="text-status-danger">*</span>}
                  </label>
                  <input
                    type="text"
                    required={!kbFile}
                    value={kbForm.title}
                    onChange={(e) =>
                      setKbForm({ ...kbForm, title: e.target.value })
                    }
                    placeholder="Clinic Hours & Accepted Insurance"
                    className="clinical-input"
                  />
                </div>

                <div>
                  <label className="clinical-label">
                    Category <span className="text-status-danger">*</span>
                  </label>
                  <SelectMenu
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
                    <option value="Accepted Insurance">Accepted Insurance</option>
                    <option value="Doctor Care-Guideline">
                      Doctor Care-Guideline
                    </option>
                    <option value="Clinic Policy">Clinic Policy</option>
                  </SelectMenu>
                </div>

                <div>
                  <label className="clinical-label">
                    Specialty Scope
                  </label>
                  <SelectMenu
                    value={kbForm.specialty_id}
                    onChange={(e) =>
                      setKbForm({
                        ...kbForm,
                        specialty_id: e.target.value ? Number(e.target.value) : '',
                      })
                    }
                    className="clinical-input"
                  >
                    <option value="">Clinic-Wide (General)</option>
                    {specialties.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </SelectMenu>
                </div>
              </div>

              <div>
                <label className="clinical-label">
                  Text Content {!kbFile && <span className="text-status-danger">*</span>}
                </label>
                <textarea
                  rows={4}
                  required={!kbFile}
                  value={kbForm.content}
                  onChange={(e) =>
                    setKbForm({ ...kbForm, content: e.target.value })
                  }
                  placeholder="Enter FAQ, intake protocol, or clinic policy text..."
                  className="clinical-input"
                />
              </div>

              <div className="flex justify-end">
                <button type="submit" disabled={creatingKb} className="btn-primary">
                  <FilePlus2 className="h-4 w-4" strokeWidth={1.5} />
                  {creatingKb ? 'Indexing...' : 'Submit & Index Document'}
                </button>
              </div>
            </form>
          </div>

          <div className="clinical-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Indexed Knowledge Documents
              </h2>
              <StatusBadge label={`${knowledgeDocs.length} Docs`} variant="slate" />
            </div>

            {editingDoc && (
              <form
                onSubmit={handleUpdateKnowledge}
                className="animate-notice-in mb-4 space-y-3 rounded-[10px] border border-accent bg-tint p-4"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-brand">
                  <span>Editing Document #{editingDoc.id}</span>
                  <button
                    type="button"
                    onClick={() => setEditingDoc(null)}
                    className="rounded-[6px] px-2 py-0.5 text-xs font-medium text-muted transition-colors duration-150 hover:bg-status-danger hover:text-surface"
                  >
                    Cancel
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={editingDoc.title}
                  onChange={(e) =>
                    setEditingDoc({ ...editingDoc, title: e.target.value })
                  }
                  className="clinical-input !py-1.5 text-xs"
                />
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
                    {savingEditDoc ? 'Re-indexing...' : 'Save & Re-index'}
                  </button>
                </div>
              </form>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {knowledgeDocs.map((doc) => {
                const docId = doc.doc_id ?? doc.id ?? 0
                const lifecycle = doc.status || 'Indexed'
                const busy = busyDocId === docId
                return (
                  <div
                    key={docId}
                    className="flex flex-col justify-between space-y-3 rounded-[10px] border border-line bg-tint-soft p-4 transition-colors duration-150 hover:border-accent hover:bg-surface"
                  >
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-ink">
                            {doc.title}
                          </div>
                          <div className="text-xs text-muted">
                            {doc.category} · {doc.specialty_name || 'Clinic-Wide'} · {doc.chunk_count ?? 0} chunks
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge label={lifecycle} />
                          <StatusBadge
                            label={doc.is_approved ? 'Approved' : 'Awaiting Doctor Approval'}
                            variant={doc.is_approved ? 'emerald' : 'amber'}
                          />
                        </div>
                      </div>
                      {doc.content && (
                        <p className="mt-2 line-clamp-3 text-xs text-muted">
                          {doc.content}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-end gap-2 border-t border-line pt-3">
                      {(lifecycle === 'Failed' || lifecycle === 'Rejected') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRetryKnowledge(docId)}
                          className="btn-secondary !px-2.5 !py-1 text-xs"
                        >
                          <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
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
                        <Pencil className="h-3 w-3" strokeWidth={1.5} />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteKnowledge(docId, doc.title)}
                        className="btn-danger-hover !px-2.5 !py-1 text-xs"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                        Archive
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: MY PROFILE */}
      {activeTab === 'profile' && (
        <MyProfilePanel
          user={profileUser}
          onProfileUpdated={(updated) => setProfileUser(updated)}
        />
      )}
    </AppShell>
  )
}
