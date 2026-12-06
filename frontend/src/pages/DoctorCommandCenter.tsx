import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  BookOpenCheck,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  FileHeart,
  HeartPulse,
  Pencil,
  PhoneForwarded,
  Play,
  Plus,
  ShieldAlert,
  Stethoscope,
  Trash2,
  User as UserIcon,
  UserCheck,
  UserX,
} from 'lucide-react'
import {
  TOKEN_STORAGE_KEY,
  adminApi,
  clinicalApi,
  extractErrorMessage,
  getAlertsWebSocketUrl,
  ragApi,
  schedulingApi,
} from '../api/client'
import { AppShell, type NavItem } from '../components/AppShell'
import { MyProfilePanel } from '../components/MyProfilePanel'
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
  WorkingHourRule,
} from '../types'
import { formatDateTime, formatSlotTime, getDoctorPhoto } from '../utils/format'

interface DoctorCommandCenterProps {
  user: User
  onLogout: () => void
}

const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '00:00').split(':')
  const h = Number(hStr)
  const m = Number(mStr)
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`
}

function countGeneratedSlots(start: string, end: string, slotMins: number): number {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  if ([sh, sm, eh, em].some(Number.isNaN) || slotMins <= 0) return 0
  const diff = eh * 60 + em - (sh * 60 + sm)
  return diff > 0 ? Math.floor(diff / slotMins) : 0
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
  const [profileUser, setProfileUser] = useState<User>(user)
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

  // Next 2 weeks appointments & edit modal state
  const [upcomingAppointments, setUpcomingAppointments] = useState<QueueAppointment[]>([])
  const [upcomingSearch, setUpcomingSearch] = useState('')
  const [upcomingStatusFilter, setUpcomingStatusFilter] = useState<string>('all')
  const [editTarget, setEditTarget] = useState<QueueAppointment | null>(null)
  const [editSlot, setEditSlot] = useState('')
  const [editStatus, setEditStatus] = useState('Confirmed')
  const [editReason, setEditReason] = useState('')
  const [editNotice, setEditNotice] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  // Doctor Working Hours / Slot Availability state
  const [workingHours, setWorkingHours] = useState<WorkingHourRule[]>([])
  const [whModalOpen, setWhModalOpen] = useState(false)
  const [editingWh, setEditingWh] = useState<WorkingHourRule | null>(null)
  const [whSelectedDays, setWhSelectedDays] = useState<number[]>([0, 1, 2, 3, 4])
  const [whStartTime, setWhStartTime] = useState('09:00')
  const [whEndTime, setWhEndTime] = useState('17:00')
  const [whSlotMinutes, setWhSlotMinutes] = useState(30)
  const [savingWh, setSavingWh] = useState(false)
  const [deletingWhId, setDeletingWhId] = useState<number | null>(null)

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
  const [viewingGuideline, setViewingGuideline] =
    useState<RagKnowledgeDoc | null>(null)
  const [liveAlert, setLiveAlert] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    setIsRefreshing(true)
    setBannerError(null)
    const [todayRes, upcomingRes, whRes, escRes, kbRes] = await Promise.allSettled([
      clinicalApi.getDoctorToday(),
      schedulingApi.getDoctorUpcoming(14),
      schedulingApi.getDoctorWorkingHours(),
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

    if (upcomingRes.status === 'fulfilled') {
      setUpcomingAppointments(upcomingRes.value)
    } else {
      errors.push(
        extractErrorMessage(upcomingRes.reason, 'Failed to load 2-week schedule.')
      )
    }

    if (whRes.status === 'fulfilled') {
      setWorkingHours(whRes.value)
    } else {
      errors.push(
        extractErrorMessage(whRes.reason, 'Failed to load slot availability.')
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
            `[${data.risk_level ?? 'High'} Risk] ${data.patient_email ?? 'Patient'}${data.mrn ? ` (${data.mrn})` : ''}: ${data.summary ?? 'Immediate clinical review required'}`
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
      setBannerSuccess(`Callback request #${escalationId} marked as resolved.`)
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to resolve callback request.'))
    } finally {
      setResolvingEscId(null)
    }
  }

  const handleApproveGuideline = async (docId: number) => {
    setApprovingDocId(docId)
    setBannerError(null)
    try {
      await ragApi.approveKnowledge(docId)
      setBannerSuccess(`Guideline #${docId} approved and published.`)
      setViewingGuideline((prev) => {
        const prevId = prev ? (prev.doc_id ?? prev.id ?? 0) : 0
        return prevId === docId ? null : prev
      })
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to approve guideline.'))
    } finally {
      setApprovingDocId(null)
    }
  }

  const openEditAppointment = (appt: QueueAppointment) => {
    setEditTarget(appt)
    // Convert ISO timestamp to local YYYY-MM-DDTHH:MM for datetime-local input
    const raw = (appt.slot_start || '').slice(0, 16)
    setEditSlot(raw)
    setEditStatus(appt.status || 'Confirmed')
    setEditReason(appt.reason || '')
    setEditNotice(appt.notice_message || '')
  }

  const handleSaveEditedAppointment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editTarget) return
    const apptId = editTarget.appointment_id ?? editTarget.id ?? 0
    setSavingEdit(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await schedulingApi.doctorEditAppointment(apptId, {
        slot_start: editSlot || undefined,
        status: editStatus,
        reason: editReason.trim() || undefined,
        notice_message: editNotice.trim(),
      })
      setBannerSuccess(`Appointment #${apptId} updated successfully.`)
      setEditTarget(null)
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to update scheduled appointment.')
      )
    } finally {
      setSavingEdit(false)
    }
  }

  const openAddWorkingHour = () => {
    setEditingWh(null)
    const existingDays = new Set(workingHours.map((w) => w.weekday))
    const missingWeekdays = [0, 1, 2, 3, 4, 5].filter((d) => !existingDays.has(d))
    setWhSelectedDays(missingWeekdays.length > 0 ? missingWeekdays : [0])
    setWhStartTime('09:00')
    setWhEndTime('17:00')
    setWhSlotMinutes(30)
    setWhModalOpen(true)
  }

  const openEditWorkingHour = (wh: WorkingHourRule) => {
    setEditingWh(wh)
    setWhSelectedDays([wh.weekday])
    setWhStartTime(wh.start_time)
    setWhEndTime(wh.end_time)
    setWhSlotMinutes(wh.slot_minutes || 30)
    setWhModalOpen(true)
  }

  const toggleWhDay = (day: number) => {
    if (editingWh) {
      setWhSelectedDays([day])
      return
    }
    setWhSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    )
  }

  const handleSaveWorkingHours = async (e: React.FormEvent) => {
    e.preventDefault()
    if (whSelectedDays.length === 0) {
      setBannerError('Please select at least one weekday for your slot schedule.')
      return
    }
    setSavingWh(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      if (editingWh) {
        await schedulingApi.updateDoctorWorkingHour(editingWh.id, {
          weekday: whSelectedDays[0],
          start_time: whStartTime,
          end_time: whEndTime,
          slot_minutes: whSlotMinutes,
        })
        setBannerSuccess(
          `Updated ${WEEKDAY_NAMES[whSelectedDays[0]]} slot hours (${formatTime12h(whStartTime)} – ${formatTime12h(whEndTime)}).`
        )
      } else {
        await schedulingApi.addDoctorWorkingHours({
          weekdays: whSelectedDays,
          start_time: whStartTime,
          end_time: whEndTime,
          slot_minutes: whSlotMinutes,
        })
        setBannerSuccess(
          `Added slot availability for ${whSelectedDays.length} day(s). Patients can now book those times.`
        )
      }
      setWhModalOpen(false)
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to save doctor slot schedule.')
      )
    } finally {
      setSavingWh(false)
    }
  }

  const handleDeleteWorkingHour = async (wh: WorkingHourRule) => {
    setDeletingWhId(wh.id)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await schedulingApi.deleteDoctorWorkingHour(wh.id)
      setBannerSuccess(
        `Removed ${WEEKDAY_NAMES[wh.weekday]} (${formatTime12h(wh.start_time)} – ${formatTime12h(wh.end_time)}) slot block.`
      )
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to delete slot schedule.')
      )
    } finally {
      setDeletingWhId(null)
    }
  }

  const filteredUpcomingAppointments = useMemo(() => {
    const q = upcomingSearch.trim().toLowerCase()
    return upcomingAppointments.filter((a) => {
      if (
        upcomingStatusFilter !== 'all' &&
        a.status.toLowerCase() !== upcomingStatusFilter.toLowerCase()
      ) {
        return false
      }
      if (!q) return true
      const haystack = [
        a.patient_name || '',
        a.mrn || '',
        a.reason || '',
        a.status || '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [upcomingAppointments, upcomingSearch, upcomingStatusFilter])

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
    {
      id: 'upcoming',
      label: 'Next 2 Weeks',
      icon: Calendar,
      badge: upcomingAppointments.length || undefined,
    },
    {
      id: 'slots',
      label: 'Slot Availability',
      icon: CalendarClock,
      badge: workingHours.length || undefined,
    },
    { id: 'ehr', label: 'Verified EHR Editor', icon: FileHeart },
    {
      id: 'governance',
      label: 'Callbacks & Guidelines',
      icon: BookOpenCheck,
      badge: openEscalations.length + unapprovedGuidelines.length || undefined,
    },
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
      pageTitle="Doctor Command Center"
      pageSubtitle="Live outpatient queue, verified EHR authoring, and clinical protocol approvals"
    >
      <PortalHeroBanner
        imageSrc="/images/hero-doctor.jpg"
        imageAlt="MediFront Physician Workspace"
        avatarSrc={getDoctorPhoto(profileUser.doctor_id, {
          avatarUrl: profileUser.avatar_url,
          gender: profileUser.gender,
          fullName: profileUser.full_name,
        })}
        avatarAlt={profileUser.full_name}
        badge="Physician Workspace · PMC Verified"
        title={profileUser.full_name}
        subtitle={`${dashboard.total_today} scheduled encounters today · ${dashboard.checked_in} waiting in clinic · ${openEscalations.length} pending callbacks`}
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
                Callbacks &amp; Guidelines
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

      {liveAlert && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-5 py-3.5 text-sm text-rose-900">
          <div className="flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <span className="font-bold">Real-Time Post-Care Alert: </span>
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
            <UserCheck className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {dashboard.checked_in}
          </div>
          <div className="mt-1 text-xs text-slate-500">Waiting in clinic</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>In Consultation</span>
            <Stethoscope className="h-4 w-4 text-[#0F3D2E]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {dashboard.in_consultation}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active exam room</div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Completed</span>
            <CheckCircle2 className="h-4 w-4 text-[#0F3D2E]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#0F3D2E]">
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
                        className="btn-secondary !px-2.5 !py-1.5 text-xs"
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
                        className="btn-secondary !px-2.5 !py-1.5 text-xs"
                      >
                        <Play className="h-3.5 w-3.5" />
                        In Consultation
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusUpdate(apptId, 'Completed')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CBD8D1] bg-[#F2F6F4] px-2.5 py-1.5 text-xs font-semibold text-[#0F3D2E] transition duration-150 hover:bg-[#E5EEE9] active:scale-[0.98] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Completed
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusUpdate(apptId, 'No-Show')}
                        className="btn-secondary !px-2.5 !py-1.5 text-xs hover:border-[#EBD2D5] hover:text-[#8B2635]"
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

      {/* TAB 1B: NEXT 2 WEEKS APPOINTMENTS */}
      {activeTab === 'upcoming' && (
        <div className="clinical-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Upcoming Appointments (Next 2 Weeks)
              </h2>
              <p className="text-xs text-slate-500">
                View and edit your scheduled consultations over the next 14 days
              </p>
            </div>
            <div className="flex items-center gap-2">
              {workingHours.length === 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('slots')}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  + Configure Slot Availability
                </button>
              )}
              <StatusBadge
                label={`${filteredUpcomingAppointments.length} of ${upcomingAppointments.length} Scheduled`}
                variant="slate"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-b border-[#E2E8F0] bg-[#F7F8F7] px-6 py-3">
            <input
              type="text"
              value={upcomingSearch}
              onChange={(e) => setUpcomingSearch(e.target.value)}
              placeholder="Search patient name, MRN, or reason..."
              className="clinical-input !py-2 text-xs sm:max-w-xs"
            />
            <select
              value={upcomingStatusFilter}
              onChange={(e) => setUpcomingStatusFilter(e.target.value)}
              aria-label="Filter upcoming appointments by status"
              className="clinical-input !w-auto !py-2 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Checked-In">Checked-In</option>
              <option value="In Consultation">In Consultation</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
              <option value="No-Show">No-Show</option>
            </select>
          </div>

          {filteredUpcomingAppointments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {upcomingAppointments.length === 0
                ? 'No appointments scheduled in the next 14 days.'
                : 'No upcoming appointments match your search or status filter.'}
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {filteredUpcomingAppointments.map((item) => {
                const apptId = item.appointment_id ?? item.id ?? 0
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
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                          <Calendar className="h-3.5 w-3.5 text-[#0F3D2E]" />
                          {formatDateTime(item.slot_start)}
                        </span>
                        {item.reason && (
                          <span className="text-slate-600">
                            Reason: {item.reason}
                          </span>
                        )}
                      </div>
                      {item.notice_message && (
                        <p className="text-xs text-[#7A5915]">
                          Notice: {item.notice_message}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditAppointment(item)}
                        className="btn-secondary !px-3 !py-1.5 text-xs"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit Appointment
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
                        Open EHR
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 1B: DOCTOR SELF-SERVICE SLOT AVAILABILITY */}
      {activeTab === 'slots' && (
        <div className="clinical-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] px-6 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Weekly Slot Availability
              </h2>
              <p className="text-xs text-slate-500">
                Add, edit, or delete your consultation days, shift hours, and slot durations
              </p>
            </div>
            <button
              type="button"
              onClick={openAddWorkingHour}
              className="btn-primary !px-3.5 !py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Slot Hours
            </button>
          </div>

          {workingHours.length === 0 ? (
            <div className="p-10 text-center">
              <CalendarClock className="mx-auto h-9 w-9 text-slate-300" />
              <h3 className="mt-3 text-sm font-bold text-slate-800">
                No Consultation Slots Configured Yet
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                Patients cannot book appointments with you until you add at least one consultation schedule below.
              </p>
              <button
                type="button"
                onClick={openAddWorkingHour}
                className="btn-primary mt-4 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Your First Slot Schedule
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {workingHours.map((wh) => {
                const slotCount = countGeneratedSlots(
                  wh.start_time,
                  wh.end_time,
                  wh.slot_minutes || 30
                )
                return (
                  <div
                    key={wh.id}
                    className="flex flex-col gap-3 px-6 py-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-lg border border-[#0F3D2E]/20 bg-[#E6EFEA] px-2.5 py-0.5 text-xs font-bold text-[#0F3D2E]">
                          {WEEKDAY_NAMES[wh.weekday] ?? `Day ${wh.weekday}`}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {formatTime12h(wh.start_time)} &ndash;{' '}
                          {formatTime12h(wh.end_time)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500">
                        Slot Duration: <span className="font-semibold text-slate-700">{wh.slot_minutes || 30} min</span>
                        {' · '}
                        Generates <span className="font-semibold text-slate-700">{slotCount}</span> bookable slots per day
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditWorkingHour(wh)}
                        className="btn-secondary !px-3 !py-1.5 text-xs"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={deletingWhId === wh.id}
                        onClick={() => handleDeleteWorkingHour(wh)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {deletingWhId === wh.id ? 'Removing...' : 'Delete'}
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
                    Patient ID <span className="font-bold text-rose-600">*</span>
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
                      BP Sys <span className="font-bold text-rose-600">*</span>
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
                      BP Dia <span className="font-bold text-rose-600">*</span>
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
                      Heart Rate <span className="font-bold text-rose-600">*</span>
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
                      Temp (°C) <span className="font-bold text-rose-600">*</span>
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
                      SpO2 (%) <span className="font-bold text-rose-600">*</span>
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
                    ICD-10 Code <span className="font-bold text-rose-600">*</span>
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
                    Diagnosis Description <span className="font-bold text-rose-600">*</span>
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
                    Medication <span className="font-bold text-rose-600">*</span>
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
                    Dosage <span className="font-bold text-rose-600">*</span>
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
                    Frequency <span className="font-bold text-rose-600">*</span>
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
                    Duration <span className="font-bold text-rose-600">*</span>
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
                  Post-Care Instructions <span className="font-bold text-rose-600">*</span>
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
                  Patient Callbacks &amp; Alerts
                </h2>
              </div>
              <StatusBadge
                label={`${openEscalations.length} Open`}
                variant={openEscalations.length > 0 ? 'red' : 'emerald'}
              />
            </div>

            {escalations.length === 0 ? (
              <p className="text-xs text-slate-500">
                No callback requests recorded.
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
                            {esc.patient_name || `Request #${esc.id}`}
                          </span>
                          {esc.mrn && (
                            <span className="ml-2 font-mono text-xs text-slate-500">
                              {esc.mrn}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {esc.risk_level && (
                            <StatusBadge
                              label={`${esc.risk_level} Risk`}
                              variant={
                                esc.risk_level.toLowerCase() === 'high'
                                  ? 'red'
                                  : esc.risk_level.toLowerCase() === 'low'
                                    ? 'slate'
                                    : 'amber'
                              }
                            />
                          )}
                          <StatusBadge
                            label={esc.status}
                            variant={isResolved ? 'emerald' : 'red'}
                          />
                        </div>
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
            <div className="relative h-24 overflow-hidden border-b border-[#E2E8F0] bg-[#0F3D2E]">
              <img
                src="/images/hero-care-team.jpg"
                alt="Clinical Team Reviewing Grounded Care Guidelines"
                className="h-full w-full object-cover object-center opacity-20"
              />
              <div className="absolute bottom-3 left-5 right-5 flex items-center justify-between gap-2 text-white">
                <span className="text-xs font-semibold tracking-wide text-white/90">
                  Doctor-Approved Clinical Knowledge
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
                  Care Guideline Approvals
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
                        className="rounded-xl border border-[#E2E8F0] bg-[#F7F8F7] p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {doc.title}
                            </div>
                            <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                              Category: {doc.category}
                              {doc.specialty_name ? ` · ${doc.specialty_name}` : ''}
                              {typeof doc.chunk_count === 'number'
                                ? ` · ${doc.chunk_count} chunks`
                                : ''}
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
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setViewingGuideline(doc)}
                            className="btn-secondary !px-3.5 !py-2 text-xs"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Open
                          </button>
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

      {/* TAB 4: MY PROFILE */}
      {activeTab === 'profile' && (
        <MyProfilePanel
          user={profileUser}
          onProfileUpdated={(updated) => setProfileUser(updated)}
        />
      )}

      {/* Doctor Edit 2-Week Appointment Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="clinical-card animate-notice-in w-full max-w-md p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#0F3D2E]" />
                <h3 className="text-base font-bold text-slate-900">
                  Edit Scheduled Appointment
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="text-xs font-semibold text-slate-400 hover:text-slate-600"
              >
                Close
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-600">
              Patient:{' '}
              <span className="font-semibold">{editTarget.patient_name}</span>
              {editTarget.mrn ? ` (${editTarget.mrn})` : ''}
            </p>

            <form onSubmit={handleSaveEditedAppointment} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Date &amp; Time <span className="font-bold text-rose-600">*</span>
                </label>
                <input
                  type="datetime-local"
                  required
                  value={editSlot}
                  onChange={(e) => setEditSlot(e.target.value)}
                  className="clinical-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Status <span className="font-bold text-rose-600">*</span>
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="clinical-input"
                >
                  <option value="Confirmed">Confirmed</option>
                  <option value="Checked-In">Checked-In</option>
                  <option value="In Consultation">In Consultation</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                  <option value="No-Show">No-Show</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Visit Reason <span className="font-bold text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="clinical-input"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Patient Notice (Optional)
                </label>
                <textarea
                  rows={2}
                  value={editNotice}
                  onChange={(e) => setEditNotice(e.target.value)}
                  placeholder="Optional reschedule or preparation note for patient..."
                  className="clinical-input"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="btn-primary"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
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
                    New Slot Date &amp; Time <span className="font-bold text-rose-600">*</span>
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
                  Notice Reason for Patient <span className="font-bold text-rose-600">*</span>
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

      {/* Full Clinical Care Guideline Viewer Modal */}
      {viewingGuideline && (() => {
        const viewingId = viewingGuideline.doc_id ?? viewingGuideline.id ?? 0
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
            onClick={() => setViewingGuideline(null)}
          >
            <div
              className="clinical-card animate-notice-in flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] px-6 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <BookOpenCheck className="h-5 w-5 shrink-0 text-[#0F3D2E]" />
                    <h3 className="text-base font-bold text-slate-900">
                      {viewingGuideline.title}
                    </h3>
                    <StatusBadge
                      label={
                        viewingGuideline.is_approved
                          ? 'Approved'
                          : 'Awaiting Doctor Approval'
                      }
                      variant={viewingGuideline.is_approved ? 'emerald' : 'amber'}
                    />
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-500">
                    Category: {viewingGuideline.category}
                    {viewingGuideline.specialty_name
                      ? ` · ${viewingGuideline.specialty_name}`
                      : ''}
                    {typeof viewingGuideline.chunk_count === 'number'
                      ? ` · ${viewingGuideline.chunk_count} indexed chunks`
                      : ''}
                    {viewingGuideline.status
                      ? ` · Status: ${viewingGuideline.status}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingGuideline(null)}
                  className="shrink-0 rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  Close
                </button>
              </div>

              <div className="flex-1 overflow-y-auto bg-[#F7F8F7] px-6 py-5">
                <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
                  <div className="whitespace-pre-wrap text-sm leading-7 text-slate-800">
                    {viewingGuideline.content?.trim()
                      ? viewingGuideline.content
                      : 'No guideline text stored for this document.'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-[#E2E8F0] bg-white px-6 py-4">
                <span className="text-[11px] text-slate-500">
                  Review the full clinical content before publishing to the Post-Care AI Guide.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewingGuideline(null)}
                    className="btn-secondary !px-4 !py-2 text-xs"
                  >
                    Close
                  </button>
                  {!viewingGuideline.is_approved && (
                    <button
                      type="button"
                      disabled={approvingDocId === viewingId}
                      onClick={() => handleApproveGuideline(viewingId)}
                      className="btn-primary !px-4 !py-2 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {approvingDocId === viewingId
                        ? 'Approving...'
                        : 'Approve Guideline'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Doctor Add / Edit Slot Availability Modal */}
      {whModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={() => setWhModalOpen(false)}
        >
          <div
            className="clinical-card animate-notice-in w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-[#0F3D2E]" />
                <h3 className="text-base font-bold text-slate-900">
                  {editingWh ? 'Edit Slot Hours' : 'Add Consultation Slot Hours'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWhModalOpen(false)}
                className="text-xs font-semibold text-slate-400 hover:text-slate-600"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveWorkingHours} className="mt-4 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-600">
                    {editingWh ? 'Day of Week' : 'Select Day(s)'}{' '}
                    <span className="font-bold text-rose-600">*</span>
                  </label>
                  {!editingWh && (
                    <div className="flex gap-1.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setWhSelectedDays([0, 1, 2, 3, 4])}
                        className="rounded border border-[#E2E8F0] px-2 py-0.5 text-slate-600 hover:bg-slate-50"
                      >
                        Mon&ndash;Fri
                      </button>
                      <button
                        type="button"
                        onClick={() => setWhSelectedDays([0, 1, 2, 3, 4, 5])}
                        className="rounded border border-[#E2E8F0] px-2 py-0.5 text-slate-600 hover:bg-slate-50"
                      >
                        Mon&ndash;Sat
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                  {WEEKDAY_NAMES.map((dayName, idx) => {
                    const selected = whSelectedDays.includes(idx)
                    return (
                      <button
                        key={dayName}
                        type="button"
                        onClick={() => toggleWhDay(idx)}
                        className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                          selected
                            ? 'border-[#0F3D2E] bg-[#0F3D2E] text-white'
                            : 'border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {dayName.slice(0, 3)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Start Time <span className="font-bold text-rose-600">*</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={whStartTime}
                    onChange={(e) => setWhStartTime(e.target.value)}
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    End Time <span className="font-bold text-rose-600">*</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={whEndTime}
                    onChange={(e) => setWhEndTime(e.target.value)}
                    className="clinical-input"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Slot Duration <span className="font-bold text-rose-600">*</span>
                </label>
                <select
                  value={whSlotMinutes}
                  onChange={(e) => setWhSlotMinutes(Number(e.target.value))}
                  className="clinical-input"
                >
                  <option value={15}>15 minutes per slot</option>
                  <option value={20}>20 minutes per slot</option>
                  <option value={30}>30 minutes per slot</option>
                  <option value={45}>45 minutes per slot</option>
                  <option value={60}>60 minutes per slot</option>
                </select>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Preview:{' '}
                  <span className="font-semibold text-[#0F3D2E]">
                    {countGeneratedSlots(whStartTime, whEndTime, whSlotMinutes)} bookable slots
                  </span>{' '}
                  per selected day.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setWhModalOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingWh}
                  className="btn-primary"
                >
                  {savingWh
                    ? 'Saving...'
                    : editingWh
                      ? 'Save Slot Changes'
                      : 'Add Slot Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  )
}
