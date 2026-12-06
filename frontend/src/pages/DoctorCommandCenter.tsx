import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  BookOpenCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck2,
  FileHeart,
  HeartPulse,
  PhoneForwarded,
  Play,
  ShieldAlert,
  Stethoscope,
  UserCheck,
  UserX,
} from 'lucide-react'
import {
  adminApi,
  clinicalApi,
  extractErrorMessage,
  ragApi,
  schedulingApi,
} from '../api/client'
import { AppShell, type NavItem } from '../components/AppShell'
import { PortalHeroBanner } from '../components/PortalHeroBanner'
import { StatusBadge } from '../components/StatusBadge'
import type {
  CreateEHRPayload,
  DoctorTodayDashboard,
  EHRRecord,
  EscalationItem,
  QueueAppointment,
  RagKnowledgeDoc,
  User,
} from '../types'
import { formatDateTime, formatSlotTime } from '../utils/format'

interface DoctorCommandCenterProps {
  user: User
  onLogout: () => void
}

const INITIAL_EHR_FORM: Omit<CreateEHRPayload, 'patient_id' | 'appointment_id'> = {
  bp_sys: 120,
  bp_dia: 80,
  heart_rate: 76,
  temp: 36.8,
  spo2: 98,
  icd_code: '',
  diagnosis_description: '',
  medication: '',
  dosage: '',
  frequency: '',
  duration: '',
  instructions: '',
}

export const DoctorCommandCenter: React.FC<DoctorCommandCenterProps> = ({
  user,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<string>('queue')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [bannerError, setBannerError] = useState<string | null>(null)
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null)

  // Queue state
  const [dashboard, setDashboard] = useState<DoctorTodayDashboard>({
    total_today: 0,
    checked_in: 0,
    in_consultation: 0,
    completed: 0,
    estimated_delay_minutes: 0,
    queue: [],
  })
  const [updatingApptId, setUpdatingApptId] = useState<number | null>(null)

  // Conflict resolution modal state
  const [resolveTarget, setResolveTarget] = useState<QueueAppointment | null>(
    null
  )
  const [resolveAction, setResolveAction] = useState<'cancel' | 'move'>('move')
  const [resolveReason, setResolveReason] = useState('')
  const [resolveNewSlot, setResolveNewSlot] = useState('')
  const [resolvingConflict, setResolvingConflict] = useState(false)

  // EHR state
  const [selectedPatientId, setSelectedPatientId] = useState<number | ''>('')
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<
    number | undefined
  >(undefined)
  const [selectedPatientLabel, setSelectedPatientLabel] = useState<string>('')
  const [patientEhr, setPatientEhr] = useState<EHRRecord | null>(null)
  const [ehrLoading, setEhrLoading] = useState(false)
  const [ehrSaving, setEhrSaving] = useState(false)
  const [ehrForm, setEhrForm] = useState(INITIAL_EHR_FORM)

  // Escalations & Guidelines state
  const [escalations, setEscalations] = useState<EscalationItem[]>([])
  const [resolutionNotes, setResolutionNotes] = useState<Record<number, string>>(
    {}
  )
  const [resolvingEscId, setResolvingEscId] = useState<number | null>(null)
  const [knowledgeDocs, setKnowledgeDocs] = useState<RagKnowledgeDoc[]>([])
  const [approvingDocId, setApprovingDocId] = useState<number | null>(null)

  const loadAll = useCallback(async () => {
    setIsRefreshing(true)
    setBannerError(null)
    const [todayRes, escRes, kbRes] = await Promise.allSettled([
      clinicalApi.getDoctorToday(),
      adminApi.getEscalations(),
      ragApi.getKnowledge(),
    ])

    const errors: string[] = []
    if (todayRes.status === 'fulfilled') {
      setDashboard(todayRes.value)
    } else {
      errors.push(
        extractErrorMessage(todayRes.reason, 'Failed to load daily queue.')
      )
    }

    if (escRes.status === 'fulfilled') {
      setEscalations(escRes.value)
    } else {
      errors.push(
        extractErrorMessage(escRes.reason, 'Failed to load escalations.')
      )
    }

    if (kbRes.status === 'fulfilled') {
      setKnowledgeDocs(kbRes.value)
    } else {
      errors.push(
        extractErrorMessage(kbRes.reason, 'Failed to load knowledge guidelines.')
      )
    }

    if (errors.length > 0) {
      setBannerError(errors[0])
    }

    setIsRefreshing(false)
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const queueItems = useMemo(
    () => dashboard.queue ?? dashboard.appointments ?? [],
    [dashboard]
  )

  const handleStatusUpdate = async (appointmentId: number, status: string) => {
    setUpdatingApptId(appointmentId)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await clinicalApi.updateAppointmentStatus(appointmentId, status)
      setBannerSuccess(`Appointment #${appointmentId} updated to ${status}.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to update status.'))
    } finally {
      setUpdatingApptId(null)
    }
  }

  const handleOpenEhr = async (
    patientId: number,
    appointmentId?: number,
    patientName?: string
  ) => {
    setSelectedPatientId(patientId)
    setSelectedAppointmentId(appointmentId)
    setSelectedPatientLabel(patientName || `Patient #${patientId}`)
    setActiveTab('ehr')
    setEhrLoading(true)
    setBannerError(null)
    try {
      const data = await clinicalApi.getEhr(patientId)
      setPatientEhr(data)
    } catch (err) {
      setPatientEhr(null)
      setBannerError(
        extractErrorMessage(
          err,
          `Unable to load existing EHR chart for Patient #${patientId}. You can still create a new verified entry below.`
        )
      )
    } finally {
      setEhrLoading(false)
    }
  }

  const handleSaveEhr = async (e: React.FormEvent) => {
    e.preventDefault()
    if (typeof selectedPatientId !== 'number') return
    setEhrSaving(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      const payload: CreateEHRPayload = {
        patient_id: selectedPatientId,
        appointment_id: selectedAppointmentId,
        bp_sys: Number(ehrForm.bp_sys),
        bp_dia: Number(ehrForm.bp_dia),
        heart_rate: Number(ehrForm.heart_rate),
        temp: Number(ehrForm.temp),
        spo2: Number(ehrForm.spo2),
        icd_code: ehrForm.icd_code.trim(),
        diagnosis_description: ehrForm.diagnosis_description.trim(),
        medication: ehrForm.medication.trim(),
        dosage: ehrForm.dosage.trim(),
        frequency: ehrForm.frequency.trim(),
        duration: ehrForm.duration.trim(),
        instructions: ehrForm.instructions.trim(),
      }
      await clinicalApi.createEhr(payload)
      setBannerSuccess(
        `Verified EHR record saved for ${selectedPatientLabel || `Patient #${selectedPatientId}`}.`
      )
      setEhrForm(INITIAL_EHR_FORM)
      const refreshed = await clinicalApi.getEhr(selectedPatientId)
      setPatientEhr(refreshed)
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to save EHR entry.'))
    } finally {
      setEhrSaving(false)
    }
  }

  const handleDoctorResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resolveTarget) return
    const apptId = resolveTarget.appointment_id ?? resolveTarget.id ?? 0
    setResolvingConflict(true)
    setBannerError(null)
    try {
      await schedulingApi.doctorResolve(apptId, {
        action: resolveAction,
        reason: resolveReason.trim(),
        new_slot_start:
          resolveAction === 'move' && resolveNewSlot
            ? resolveNewSlot.length === 16
              ? `${resolveNewSlot}:00`
              : resolveNewSlot
            : undefined,
      })
      setBannerSuccess(
        `Conflict resolved for ${resolveTarget.patient_name} (${resolveAction}).`
      )
      setResolveTarget(null)
      setResolveReason('')
      setResolveNewSlot('')
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to resolve scheduling conflict.')
      )
    } finally {
      setResolvingConflict(false)
    }
  }

  const handleResolveEscalation = async (escalationId: number) => {
    const note = (resolutionNotes[escalationId] || '').trim()
    if (!note) {
      setBannerError('Please enter a resolution note before resolving.')
      return
    }
    setResolvingEscId(escalationId)
    setBannerError(null)
    try {
      await adminApi.resolveEscalation(escalationId, note)
      setBannerSuccess(`Escalation #${escalationId} marked as resolved.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to resolve escalation.'))
    } finally {
      setResolvingEscId(null)
    }
  }

  const handleApproveGuideline = async (docId: number) => {
    setApprovingDocId(docId)
    setBannerError(null)
    try {
      await ragApi.approveKnowledge(docId)
      setBannerSuccess(`Guideline #${docId} approved and indexed for RAG.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to approve guideline.'))
    } finally {
      setApprovingDocId(null)
    }
  }

  const openEscalations = useMemo(
    () =>
      escalations.filter((e) => e.status.toLowerCase() !== 'resolved'),
    [escalations]
  )

  const unapprovedGuidelines = useMemo(
    () => knowledgeDocs.filter((doc) => doc.is_approved === false),
    [knowledgeDocs]
  )

  const navItems: NavItem[] = [
    {
      id: 'queue',
      label: "Today's Queue",
      icon: ClipboardList,
      badge: dashboard.total_today || undefined,
    },
    { id: 'ehr', label: 'Verified EHR Editor', icon: FileHeart },
    {
      id: 'governance',
      label: 'Escalations & Guidelines',
      icon: BookOpenCheck,
      badge: openEscalations.length + unapprovedGuidelines.length || undefined,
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
      pageTitle="Doctor Command Center"
      pageSubtitle="Live outpatient queue, verified EHR authoring, and clinical protocol approvals"
    >
      <PortalHeroBanner
        imageSrc="/images/hero-doctor.jpg"
        imageAlt="MediFront Physician Workspace"
        avatarSrc="/images/doctor-1.jpg"
        avatarAlt={user.full_name}
        badge="Physician Workspace · PMC Verified"
        title={user.full_name}
        subtitle={`${dashboard.total_today} scheduled encounters today · ${dashboard.checked_in} waiting in clinic · ${openEscalations.length} open escalations`}
        actions={
          <div className="flex flex-wrap gap-2">
            {activeTab !== 'ehr' && (
              <button
                type="button"
                onClick={() => setActiveTab('ehr')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#1B3B35] shadow-sm transition hover:bg-emerald-50"
              >
                <FileHeart className="h-3.5 w-3.5" />
                EHR Editor
              </button>
            )}
            {activeTab !== 'governance' && (
              <button
                type="button"
                onClick={() => setActiveTab('governance')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <BookOpenCheck className="h-3.5 w-3.5" />
                Guidelines &amp; Escalations
              </button>
            )}
          </div>
        }
      />

      {/* Overrun Delay Alert */}
      {dashboard.estimated_delay_minutes > 0 && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-sm text-amber-900">
          <div className="flex items-center gap-3">
            <Clock className="h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <span className="font-bold">Clinic Overrun Delay Alert: </span>
              Estimated queue delay is{' '}
              <span className="font-bold">
                {dashboard.estimated_delay_minutes} minutes
              </span>
              . Consider resolving or moving upcoming slots.
            </div>
          </div>
          <StatusBadge
            label={`+${dashboard.estimated_delay_minutes} min`}
            variant="amber"
          />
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

      {/* Daily KPI Cards */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Total Today</span>
            <ClipboardList className="h-4 w-4 text-[#1B3B35]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {dashboard.total_today}
          </div>
          <div className="mt-1 text-xs text-slate-500">Scheduled encounters</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Checked-In</span>
            <UserCheck className="h-4 w-4 text-sky-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-sky-700">
            {dashboard.checked_in}
          </div>
          <div className="mt-1 text-xs text-slate-500">Waiting in clinic</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>In Consultation</span>
            <Stethoscope className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-700">
            {dashboard.in_consultation}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active exam room</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {dashboard.completed}
          </div>
          <div className="mt-1 text-xs text-slate-500">Finished visits today</div>
        </div>
      </div>

      {/* TAB 1: DAILY QUEUE */}
      {activeTab === 'queue' && (
        <div className="clinical-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Today&apos;s Patient Queue
              </h2>
              <p className="text-xs text-slate-500">
                Transition patient status, resolve slot conflicts, or open
                verified EHR charts
              </p>
            </div>
            <StatusBadge
              label={`${queueItems.length} Patients`}
              variant="slate"
            />
          </div>

          {queueItems.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No appointments queued for today.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {queueItems.map((item) => {
                const apptId = item.appointment_id ?? item.id ?? 0
                const busy = updatingApptId === apptId
                return (
                  <div
                    key={apptId}
                    className="flex flex-col gap-4 p-5 transition hover:bg-slate-50/70 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {item.patient_name}
                        </span>
                        {item.mrn && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                            {item.mrn}
                          </span>
                        )}
                        <StatusBadge label={item.status} />
                        {item.is_late_standby && (
                          <StatusBadge
                            label="Late / Standby"
                            variant="amber"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {formatSlotTime(item.slot_start)} (
                          {formatDateTime(item.slot_start)})
                        </span>
                        {item.reason && (
                          <span className="text-slate-600">
                            Reason: {item.reason}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusUpdate(apptId, 'Checked-In')}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Checked-In
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          handleStatusUpdate(apptId, 'In Consultation')
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        In Consultation
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusUpdate(apptId, 'Completed')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Completed
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusUpdate(apptId, 'No-Show')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <UserX className="h-3.5 w-3.5" />
                        No-Show
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setResolveTarget(item)
                          setResolveAction('move')
                          setResolveReason('')
                          setResolveNewSlot('')
                        }}
                        className="btn-secondary !px-2.5 !py-1.5 text-xs"
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        Resolve Conflict
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleOpenEhr(
                            item.patient_id,
                            apptId,
                            item.patient_name
                          )
                        }
                        className="btn-primary !px-3 !py-1.5 text-xs"
                      >
                        <FileHeart className="h-3.5 w-3.5" />
                        Open EHR Chart
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VERIFIED EHR EDITOR */}
      {activeTab === 'ehr' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Patient Context & Existing Chart */}
          <div className="clinical-card p-6 lg:col-span-5 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Patient Chart Summary
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Load any patient record by ID or via &ldquo;Open EHR Chart&rdquo;
                in the queue.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                value={selectedPatientId}
                onChange={(e) =>
                  setSelectedPatientId(
                    e.target.value ? Number(e.target.value) : ''
                  )
                }
                placeholder="Patient ID"
                className="clinical-input"
              />
              <button
                type="button"
                disabled={typeof selectedPatientId !== 'number' || ehrLoading}
                onClick={() =>
                  typeof selectedPatientId === 'number' &&
                  handleOpenEhr(selectedPatientId, selectedAppointmentId)
                }
                className="btn-secondary shrink-0"
              >
                {ehrLoading ? 'Loading...' : 'Load Chart'}
              </button>
            </div>

            {patientEhr ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F4F7F6]/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">
                      {patientEhr.full_name ||
                        selectedPatientLabel ||
                        `Patient #${patientEhr.patient_id}`}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#1B3B35]">
                      {patientEhr.mrn || `PT-${patientEhr.patient_id}`}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-600">
                    <span>Blood: {patientEhr.blood_group || '—'}</span>
                    <span>·</span>
                    <span>Gender: {patientEhr.gender || '—'}</span>
                  </div>
                  {patientEhr.allergies && (
                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                      Allergies: {patientEhr.allergies}
                    </div>
                  )}
                </div>

                {/* Recent Diagnoses */}
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Recorded Diagnoses
                  </div>
                  {(() => {
                    const diagnoses =
                      patientEhr.diagnoses && patientEhr.diagnoses.length > 0
                        ? patientEhr.diagnoses
                        : (patientEhr.entries ?? [])
                            .filter((e) => e.icd_code || e.diagnosis_description)
                            .map((e, i) => ({
                              id: e.id ?? i,
                              icd_code: e.icd_code ?? '—',
                              diagnosis_description:
                                e.diagnosis_description ?? '—',
                            }))
                    return diagnoses.length > 0 ? (
                      <div className="space-y-2">
                        {diagnoses.slice(0, 4).map((d, i) => (
                          <div
                            key={d.id ?? i}
                            className="rounded-xl border border-[#E2E8F0] p-3 text-xs"
                          >
                            <span className="font-mono font-bold text-[#1B3B35]">
                              {d.icd_code}
                            </span>{' '}
                            — {d.diagnosis_description}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        No prior diagnoses loaded.
                      </p>
                    )
                  })()}
                </div>

                {/* Recent Prescriptions */}
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Recorded Prescriptions
                  </div>
                  {(() => {
                    const prescriptions =
                      patientEhr.prescriptions &&
                      patientEhr.prescriptions.length > 0
                        ? patientEhr.prescriptions
                        : (patientEhr.entries ?? [])
                            .filter((e) => e.medication)
                            .map((e, i) => ({
                              id: e.id ?? i,
                              medication: e.medication ?? '—',
                              dosage: e.dosage ?? '—',
                              frequency: e.frequency ?? '—',
                              duration: e.duration ?? '—',
                            }))
                    return prescriptions.length > 0 ? (
                      <div className="space-y-2">
                        {prescriptions.slice(0, 4).map((p, i) => (
                          <div
                            key={p.id ?? i}
                            className="rounded-xl border border-[#E2E8F0] p-3 text-xs"
                          >
                            <span className="font-bold text-slate-900">
                              {p.medication}
                            </span>{' '}
                            ({p.dosage}) · {p.frequency} · {p.duration}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        No prior prescriptions loaded.
                      </p>
                    )
                  })()}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#E2E8F0] p-6 text-center text-xs text-slate-500">
                Select a patient from Today&apos;s Queue or enter a Patient ID
                above to view and author their verified EHR.
              </div>
            )}
          </div>

          {/* Physician-Only Verified EHR Form */}
          <div className="clinical-card p-6 lg:col-span-7">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Author Verified Clinical Encounter
                </h2>
                <p className="text-xs text-slate-500">
                  Signed by {user.full_name} · Persists vitals, ICD-10
                  diagnosis, prescription &amp; post-care instructions
                </p>
              </div>
              <StatusBadge label="Physician Only" variant="emerald" />
            </div>

            <form onSubmit={handleSaveEhr} className="space-y-5">
              {/* Patient & Appointment ID */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Patient ID *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={selectedPatientId}
                    onChange={(e) =>
                      setSelectedPatientId(
                        e.target.value ? Number(e.target.value) : ''
                      )
                    }
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Appointment ID (Optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={selectedAppointmentId ?? ''}
                    onChange={(e) =>
                      setSelectedAppointmentId(
                        e.target.value ? Number(e.target.value) : undefined
                      )
                    }
                    placeholder="Linked appointment ID"
                    className="clinical-input"
                  />
                </div>
              </div>

              {/* Vitals */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                  <HeartPulse className="h-3.5 w-3.5 text-rose-500" />
                  Clinical Vitals
                </div>
                <div className="grid gap-3 sm:grid-cols-5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      BP Sys *
                    </label>
                    <input
                      type="number"
                      required
                      value={ehrForm.bp_sys}
                      onChange={(e) =>
                        setEhrForm({
                          ...ehrForm,
                          bp_sys: Number(e.target.value),
                        })
                      }
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      BP Dia *
                    </label>
                    <input
                      type="number"
                      required
                      value={ehrForm.bp_dia}
                      onChange={(e) =>
                        setEhrForm({
                          ...ehrForm,
                          bp_dia: Number(e.target.value),
                        })
                      }
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      Heart Rate *
                    </label>
                    <input
                      type="number"
                      required
                      value={ehrForm.heart_rate}
                      onChange={(e) =>
                        setEhrForm({
                          ...ehrForm,
                          heart_rate: Number(e.target.value),
                        })
                      }
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      Temp (°C) *
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={ehrForm.temp}
                      onChange={(e) =>
                        setEhrForm({
                          ...ehrForm,
                          temp: Number(e.target.value),
                        })
                      }
                      className="clinical-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">
                      SpO2 (%) *
                    </label>
                    <input
                      type="number"
                      required
                      value={ehrForm.spo2}
                      onChange={(e) =>
                        setEhrForm({
                          ...ehrForm,
                          spo2: Number(e.target.value),
                        })
                      }
                      className="clinical-input"
                    />
                  </div>
                </div>
              </div>

              {/* ICD-10 Diagnosis */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    ICD-10 Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.icd_code}
                    onChange={(e) =>
                      setEhrForm({ ...ehrForm, icd_code: e.target.value })
                    }
                    placeholder="e.g., J06.9"
                    className="clinical-input font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Diagnosis Description *
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.diagnosis_description}
                    onChange={(e) =>
                      setEhrForm({
                        ...ehrForm,
                        diagnosis_description: e.target.value,
                      })
                    }
                    placeholder="Acute upper respiratory infection"
                    className="clinical-input"
                  />
                </div>
              </div>

              {/* Prescription */}
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Medication *
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.medication}
                    onChange={(e) =>
                      setEhrForm({ ...ehrForm, medication: e.target.value })
                    }
                    placeholder="Amoxicillin"
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Dosage *
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.dosage}
                    onChange={(e) =>
                      setEhrForm({ ...ehrForm, dosage: e.target.value })
                    }
                    placeholder="500 mg"
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Frequency *
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.frequency}
                    onChange={(e) =>
                      setEhrForm({ ...ehrForm, frequency: e.target.value })
                    }
                    placeholder="BID (Twice daily)"
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Duration *
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.duration}
                    onChange={(e) =>
                      setEhrForm({ ...ehrForm, duration: e.target.value })
                    }
                    placeholder="7 days"
                    className="clinical-input"
                  />
                </div>
              </div>

              {/* Post-Care Instructions */}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Post-Care Instructions *
                </label>
                <textarea
                  rows={3}
                  required
                  value={ehrForm.instructions}
                  onChange={(e) =>
                    setEhrForm({ ...ehrForm, instructions: e.target.value })
                  }
                  placeholder="Hydrate well, complete full antibiotic course, return immediately if fever persists > 48 hours."
                  className="clinical-input"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={ehrSaving || typeof selectedPatientId !== 'number'}
                  className="btn-primary"
                >
                  <FileCheck2 className="h-4 w-4" />
                  {ehrSaving ? 'Saving Verified EHR...' : 'Sign & Save EHR Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: ESCALATIONS & GUIDELINE APPROVALS */}
      {activeTab === 'governance' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Open Escalations */}
          <div className="clinical-card p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <PhoneForwarded className="h-4 w-4 text-rose-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Patient Escalations
                </h2>
              </div>
              <StatusBadge
                label={`${openEscalations.length} Open`}
                variant={openEscalations.length > 0 ? 'red' : 'emerald'}
              />
            </div>

            {escalations.length === 0 ? (
              <p className="text-xs text-slate-500">
                No escalations recorded.
              </p>
            ) : (
              <div className="space-y-3.5">
                {escalations.map((esc) => {
                  const isResolved = esc.status.toLowerCase() === 'resolved'
                  return (
                    <div
                      key={esc.id}
                      className="rounded-2xl border border-[#E2E8F0] bg-[#F4F7F6]/60 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-bold text-slate-900">
                            {esc.patient_name || `Escalation #${esc.id}`}
                          </span>
                          {esc.mrn && (
                            <span className="ml-2 font-mono text-xs text-slate-500">
                              {esc.mrn}
                            </span>
                          )}
                        </div>
                        <StatusBadge
                          label={esc.status}
                          variant={isResolved ? 'emerald' : 'red'}
                        />
                      </div>
                      <p className="text-xs text-slate-700">{esc.reason}</p>
                      {esc.created_at && (
                        <div className="text-[11px] text-slate-400">
                          Raised: {formatDateTime(esc.created_at)}
                        </div>
                      )}

                      {isResolved ? (
                        esc.resolution_note && (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                            <span className="font-semibold">Resolution: </span>
                            {esc.resolution_note}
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
                            placeholder="Enter clinical resolution note..."
                            className="clinical-input !py-2 text-xs"
                          />
                          <button
                            type="button"
                            disabled={resolvingEscId === esc.id}
                            onClick={() => handleResolveEscalation(esc.id)}
                            className="btn-primary shrink-0 !px-3 !py-2 text-xs"
                          >
                            {resolvingEscId === esc.id
                              ? 'Saving...'
                              : 'Resolve'}
                          </button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Unapproved Doctor Care-Guidelines */}
          <div className="clinical-card overflow-hidden">
            <div className="relative h-28 overflow-hidden border-b border-[#E2E8F0]">
              <img
                src="/images/hero-care-team.jpg"
                alt="Clinical Team Reviewing Grounded Care Guidelines"
                className="h-full w-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1B3B35]/85 via-[#1B3B35]/35 to-transparent" />
              <div className="absolute bottom-3 left-5 right-5 flex items-center justify-between gap-2 text-white">
                <span className="text-xs font-semibold tracking-wide text-emerald-100">
                  Doctor-Approved RAG Clinical Knowledge
                </span>
                <StatusBadge
                  label={`${unapprovedGuidelines.length} Awaiting Approval`}
                  variant={unapprovedGuidelines.length > 0 ? 'amber' : 'emerald'}
                />
              </div>
            </div>

            <div className="p-6">
              <div className="mb-4 flex items-center gap-2">
                <BookOpenCheck className="h-4 w-4 text-[#1B3B35]" />
                <h2 className="text-base font-bold text-slate-900">
                  Guideline Approvals (RAG)
                </h2>
              </div>

              {unapprovedGuidelines.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E2E8F0] p-6 text-center text-xs text-slate-500">
                  All Doctor Care-Guidelines in the knowledge base are approved.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {unapprovedGuidelines.map((doc) => {
                    const docId = doc.doc_id ?? doc.id ?? 0
                    return (
                      <div
                        key={docId}
                        className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {doc.title}
                            </div>
                            <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                              Category: {doc.category}
                            </div>
                          </div>
                          <StatusBadge
                            label="Awaiting Doctor Approval"
                            variant="amber"
                          />
                        </div>
                        <p className="line-clamp-3 text-xs leading-relaxed text-slate-700">
                          {doc.content}
                        </p>
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={approvingDocId === docId}
                            onClick={() => handleApproveGuideline(docId)}
                            className="btn-primary !px-3.5 !py-2 text-xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {approvingDocId === docId
                              ? 'Approving...'
                              : 'Approve Guideline'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Doctor Conflict Resolution Modal */}
      {resolveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="clinical-card w-full max-w-md p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Resolve Scheduling Conflict
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="text-xs font-semibold text-slate-400 hover:text-slate-600"
              >
                Close
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-600">
              Patient:{' '}
              <span className="font-semibold">{resolveTarget.patient_name}</span>{' '}
              · Slot: {formatDateTime(resolveTarget.slot_start)}
            </p>

            <form
              onSubmit={handleDoctorResolveSubmit}
              className="mt-4 space-y-4"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Resolution Action
                </label>
                <select
                  value={resolveAction}
                  onChange={(e) =>
                    setResolveAction(e.target.value as 'cancel' | 'move')
                  }
                  className="clinical-input"
                >
                  <option value="move">Move to New Slot</option>
                  <option value="cancel">Cancel Appointment</option>
                </select>
              </div>

              {resolveAction === 'move' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    New Slot Date &amp; Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={resolveNewSlot}
                    onChange={(e) => setResolveNewSlot(e.target.value)}
                    className="clinical-input"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Notice Reason for Patient *
                </label>
                <textarea
                  rows={3}
                  required
                  value={resolveReason}
                  onChange={(e) => setResolveReason(e.target.value)}
                  placeholder="e.g., Emergency procedure overrun; shifted by 30 minutes."
                  className="clinical-input"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResolveTarget(null)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resolvingConflict}
                  className="btn-primary"
                >
                  {resolvingConflict ? 'Applying...' : 'Confirm Resolution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  )
}
