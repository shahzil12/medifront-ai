import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  ShieldAlert,
  Stethoscope,
  User as UserIcon,
  XCircle,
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
import { AnimatedWritingDoctor } from '../components/AnimatedWritingDoctor'
import { AppShell, type NavItem } from '../components/AppShell'
import { MyProfilePanel } from '../components/MyProfilePanel'
import { PortalHeroBanner } from '../components/PortalHeroBanner'
import { CountUpNumber } from '../components/Reveal'
import { SelectMenu } from '../components/SelectMenu'
import { StatusBadge } from '../components/StatusBadge'
import {
  TimetableSetupModal,
  WeeklySlotTimetable,
  countDaySlots,
  type TimetableDayDraft,
} from '../components/doctor/WeeklySlotTimetable'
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
import { formatDateTime, formatSlotTime, getDoctorPhoto, handleDoctorPhotoError } from '../utils/format'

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

const INITIAL_EHR_FORM: Omit<
  CreateEHRPayload,
  'patient_id' | 'appointment_id' | 'bp_sys' | 'bp_dia' | 'heart_rate' | 'temp' | 'spo2'
> = {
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
    pending: 0,
    confirmed: 0,
    completed: 0,
    left: 0,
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
  const [timetableModalOpen, setTimetableModalOpen] = useState(false)
  const [timetableDrafts, setTimetableDrafts] = useState<TimetableDayDraft[]>([])
  const [savingTimetable, setSavingTimetable] = useState(false)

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
  const [isWritingNotes, setIsWritingNotes] = useState(false)
  const writingTimeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (writingTimeoutRef.current !== null) {
        window.clearTimeout(writingTimeoutRef.current)
      }
    }
  }, [])

  const triggerDoctorWriting = useCallback(() => {
    setIsWritingNotes(true)
    if (writingTimeoutRef.current !== null) {
      window.clearTimeout(writingTimeoutRef.current)
    }
    writingTimeoutRef.current = window.setTimeout(() => {
      setIsWritingNotes(false)
      writingTimeoutRef.current = null
    }, 950)
  }, [])

  const updateEhrField = useCallback(
    (patch: Partial<typeof INITIAL_EHR_FORM>) => {
      setEhrForm((prev) => ({ ...prev, ...patch }))
      triggerDoctorWriting()
    },
    [triggerDoctorWriting]
  )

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

  const handleToggleComplete = async (
    appointmentId: number,
    completed: boolean
  ) => {
    setUpdatingApptId(appointmentId)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      await clinicalApi.completeConsultation(appointmentId, completed)
      setBannerSuccess(
        completed
          ? `Appointment #${appointmentId} marked as completed.`
          : `Appointment #${appointmentId} reopened in today's queue.`
      )
      await loadAll()
    } catch (err) {
      setBannerError(extractErrorMessage(err, 'Failed to update queue completion.'))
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
      if (writingTimeoutRef.current !== null) {
        window.clearTimeout(writingTimeoutRef.current)
        writingTimeoutRef.current = null
      }
      setIsWritingNotes(false)
      const refreshed = await clinicalApi.getEhr(selectedPatientId)
      setPatientEhr(refreshed)
      await loadAll()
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

  const openTimetableEditor = (focusDay?: number) => {
    const drafts: TimetableDayDraft[] = [0, 1, 2, 3, 4, 5, 6].map((day) => {
      const primary = workingHours.find((w) => w.weekday === day)
      const isFocused = focusDay !== undefined && focusDay === day
      return {
        day,
        enabled: isFocused
          ? true
          : workingHours.length === 0
            ? day <= 4
            : Boolean(primary),
        start_time: primary?.start_time ?? '09:00',
        end_time: primary?.end_time ?? '17:00',
        slot_minutes: primary?.slot_minutes ?? 30,
        existingId: primary?.id ?? null,
      }
    })
    setTimetableDrafts(drafts)
    setTimetableModalOpen(true)
  }

  const handleSaveTimetable = async (e: React.FormEvent) => {
    e.preventDefault()
    for (const row of timetableDrafts) {
      if (row.enabled && countDaySlots(row.start_time, row.end_time, row.slot_minutes) <= 0) {
        setBannerError(
          `Invalid time range for ${WEEKDAY_NAMES[row.day]}: End time must be after start time.`
        )
        return
      }
    }

    setSavingTimetable(true)
    setBannerError(null)
    setBannerSuccess(null)
    try {
      let addedDays = 0
      let updatedDays = 0
      let removedDays = 0

      // Group newly enabled days by identical (start_time, end_time, slot_minutes)
      const newGroups = new Map<
        string,
        { weekdays: number[]; start_time: string; end_time: string; slot_minutes: number }
      >()

      for (const row of timetableDrafts) {
        if (row.enabled && !row.existingId) {
          const key = `${row.start_time}|${row.end_time}|${row.slot_minutes}`
          const existing = newGroups.get(key)
          if (existing) {
            existing.weekdays.push(row.day)
          } else {
            newGroups.set(key, {
              weekdays: [row.day],
              start_time: row.start_time,
              end_time: row.end_time,
              slot_minutes: row.slot_minutes,
            })
          }
          addedDays += 1
        } else if (row.enabled && row.existingId) {
          const orig = workingHours.find((w) => w.id === row.existingId)
          if (
            orig &&
            (orig.start_time !== row.start_time ||
              orig.end_time !== row.end_time ||
              (orig.slot_minutes || 30) !== row.slot_minutes)
          ) {
            await schedulingApi.updateDoctorWorkingHour(row.existingId, {
              weekday: row.day,
              start_time: row.start_time,
              end_time: row.end_time,
              slot_minutes: row.slot_minutes,
            })
            updatedDays += 1
          }
        } else if (!row.enabled && row.existingId) {
          const dayRules = workingHours.filter((w) => w.weekday === row.day)
          for (const rule of dayRules) {
            await schedulingApi.deleteDoctorWorkingHour(rule.id)
          }
          removedDays += 1
        }
      }

      for (const grp of newGroups.values()) {
        await schedulingApi.addDoctorWorkingHours(grp)
      }

      setTimetableModalOpen(false)
      if (addedDays === 0 && updatedDays === 0 && removedDays > 0) {
        setBannerSuccess(`Removed ${removedDays} day(s) from consultation timetable.`)
      } else if (addedDays + updatedDays + removedDays > 0) {
        setBannerSuccess('Consultation timetable schedule saved and updated.')
      } else {
        setBannerSuccess('No schedule changes detected.')
      }
      await loadAll()
    } catch (err) {
      setBannerError(
        extractErrorMessage(err, 'Failed to save consultation timetable schedule.')
      )
    } finally {
      setSavingTimetable(false)
    }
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
      label: 'Upcoming Appointments',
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
      id: 'callbacks',
      label: 'Callback Alerts',
      icon: PhoneForwarded,
      badge: openEscalations.length || undefined,
    },
    {
      id: 'guidelines',
      label: 'Care Guidelines',
      icon: BookOpenCheck,
      badge: unapprovedGuidelines.length || undefined,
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
      {activeTab === 'queue' && (
        <>
          <PortalHeroBanner
            imageSrc="/images/hero-stethoscope.jpg"
            imageAlt="MediFront Clinical Stethoscope"
            avatarSrc={getDoctorPhoto(profileUser.doctor_id, {
              avatarUrl: profileUser.avatar_url,
              gender: profileUser.gender,
              fullName: profileUser.full_name,
            })}
            avatarAlt={profileUser.full_name}
            onAvatarError={(e) =>
              handleDoctorPhotoError(e, profileUser.doctor_id, {
                gender: profileUser.gender,
                fullName: profileUser.full_name,
              })
            }
            badge="Physician Workspace · PMC Verified"
            title={profileUser.full_name}
            subtitle={`${dashboard.total_today} visits today · ${dashboard.completed} completed · ${dashboard.left ?? Math.max(0, dashboard.total_today - dashboard.completed)} left · ${openEscalations.length} open callbacks`}
            actions={
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('ehr')}
                  className="btn-primary border border-white/35 !px-4 !py-2 text-xs"
                >
                  <FileHeart className="h-4 w-4" strokeWidth={1.5} />
                  EHR Editor
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('callbacks')}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-brand bg-surface px-4 py-2 text-xs font-semibold text-brand transition-colors duration-150 hover:bg-tint active:scale-[0.98]"
                >
                  <PhoneForwarded className="h-4 w-4" strokeWidth={1.5} />
                  Callback Alerts
                </button>
              </div>
            }
          />

          {/* Overrun Delay Alert */}
          {dashboard.estimated_delay_minutes > 0 && (
            <div className="animate-toast-in mb-5 flex items-center justify-between gap-3 rounded-[10px] border border-line bg-tint px-5 py-3.5 text-sm text-ink">
              <div className="flex items-center gap-3">
                <Clock className="h-5 w-5 shrink-0 text-brand" strokeWidth={1.5} />
                <div>
                  <span className="font-semibold text-brand">Clinic Overrun Delay Alert: </span>
                  Estimated queue delay is{' '}
                  <span className="font-semibold text-brand">
                    {dashboard.estimated_delay_minutes} minutes
                  </span>
                  . Consider resolving or moving upcoming slots.
                </div>
              </div>
              <StatusBadge
                label={`+${dashboard.estimated_delay_minutes} min`}
                variant="blue"
              />
            </div>
          )}
        </>
      )}

      {liveAlert && (
        <div className="animate-toast-in mb-5 flex items-center justify-between gap-3 rounded-[10px] border border-status-danger bg-status-danger px-5 py-3.5 text-sm font-medium text-surface">
          <div className="flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 shrink-0" strokeWidth={1.5} />
            <div>
              <span className="font-semibold">Real-Time Post-Care Alert: </span>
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

      {/* Daily KPI Cards (shown only in Today's Queue) */}
      {activeTab === 'queue' && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="clinical-card p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Total Today</span>
              <ClipboardList className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
            </div>
            <div className="mt-2 text-2xl font-semibold text-ink">
              <CountUpNumber value={dashboard.total_today} />
            </div>
            <div className="mt-1 text-xs text-muted">Active visits today</div>
          </div>

          <div className="clinical-card p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Pending Confirmation</span>
              <Clock className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
            </div>
            <div className="mt-2 text-2xl font-semibold text-status-warning">
              <CountUpNumber value={dashboard.pending ?? 0} />
            </div>
            <div className="mt-1 text-xs text-muted">Awaiting your confirmation</div>
          </div>

          <div className="clinical-card p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Completed</span>
              <CheckCircle2 className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
            </div>
            <div className="mt-2 text-2xl font-semibold text-brand">
              <CountUpNumber value={dashboard.completed} />
            </div>
            <div className="mt-1 text-xs text-muted">Finished consultations</div>
          </div>

          <div className="clinical-card p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted">
              <span>Patients Left</span>
              <Stethoscope className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
            </div>
            <div className="mt-2 text-2xl font-semibold text-ink">
              <CountUpNumber value={dashboard.left ?? Math.max(0, dashboard.total_today - dashboard.completed)} />
            </div>
            <div className="mt-1 text-xs text-muted">Remaining in queue today</div>
          </div>
        </div>
      )}

      {/* TAB 1: DAILY QUEUE */}
      {activeTab === 'queue' && (
        <div className="clinical-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Today&apos;s Patient Queue
              </h2>
              <p className="text-xs text-muted">
                Confirm pending bookings, track completed vs remaining visits, or open patient charts
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                label={`${dashboard.completed} Completed`}
                variant="emerald"
              />
              <StatusBadge
                label={`${dashboard.left ?? Math.max(0, dashboard.total_today - dashboard.completed)} Left`}
                variant="amber"
              />
            </div>
          </div>

          {queueItems.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted">
              No appointments queued for today.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {queueItems.map((item) => {
                const apptId = item.appointment_id ?? item.id ?? 0
                const busy = updatingApptId === apptId
                return (
                  <div
                    key={apptId}
                    className="flex flex-col gap-4 p-5 transition-colors duration-150 hover:bg-tint-soft lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">
                          {item.patient_name}
                        </span>
                        {item.mrn && (
                          <span className="rounded-[6px] border border-line bg-tint-soft px-2 py-0.5 font-mono text-xs font-medium text-muted">
                            {item.mrn}
                          </span>
                        )}
                        <StatusBadge label={item.status} />
                        {item.consultation_completed && (
                          <StatusBadge label="Visit Completed" variant="emerald" />
                        )}
                        {item.is_late_standby && (
                          <StatusBadge
                            label="Late / Standby"
                            variant="amber"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-muted-icon" strokeWidth={1.5} />
                          {formatSlotTime(item.slot_start)} (
                          {formatDateTime(item.slot_start)})
                        </span>
                        {item.reason && (
                          <span>
                            Reason: {item.reason}
                          </span>
                        )}
                      </div>
                      {item.latest_vitals && (
                        <div className="inline-flex flex-wrap items-center gap-2 rounded-[6px] border border-line bg-tint px-2.5 py-1 text-xs text-ink">
                          <HeartPulse className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
                          <span>
                            Vitals: BP {item.latest_vitals.bp_sys}/{item.latest_vitals.bp_dia} · HR {item.latest_vitals.heart_rate} · {item.latest_vitals.temp}°C · SpO2 {item.latest_vitals.spo2}%
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.status === 'Pending' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatusUpdate(apptId, 'Confirmed')}
                          className="btn-primary !px-3 !py-1.5 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Confirm
                        </button>
                      )}

                      {item.status === 'Confirmed' && !item.consultation_completed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleComplete(apptId, true)}
                          className="btn-secondary !px-2.5 !py-1.5 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Mark Complete
                        </button>
                      )}

                      {item.status === 'Confirmed' && item.consultation_completed && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleComplete(apptId, false)}
                          className="btn-secondary !px-2.5 !py-1.5 text-xs"
                        >
                          Reopen Visit
                        </button>
                      )}

                      {item.status !== 'Cancelled' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleStatusUpdate(apptId, 'Cancelled')}
                          className="btn-danger-hover !px-2.5 !py-1.5 text-xs"
                        >
                          <XCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Cancel
                        </button>
                      )}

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
                        <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                        <FileHeart className="h-3.5 w-3.5" strokeWidth={1.5} />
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

      {/* TAB 1B: UPCOMING APPOINTMENTS */}
      {activeTab === 'upcoming' && (
        <div className="clinical-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Upcoming Appointments
              </h2>
              <p className="text-xs text-muted">
                Scheduled consultations over the next 14 days
              </p>
            </div>
            <div className="flex items-center gap-2">
              {workingHours.length === 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('slots')}
                  className="btn-secondary !px-3 !py-1.5 text-xs"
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

          <div className="flex flex-wrap items-center gap-3 border-b border-line bg-tint-soft px-6 py-3">
            <input
              type="text"
              value={upcomingSearch}
              onChange={(e) => setUpcomingSearch(e.target.value)}
              placeholder="Search patient name, MRN, or reason..."
              className="clinical-input !py-2 text-xs sm:max-w-xs"
            />
            <SelectMenu
              value={upcomingStatusFilter}
              onChange={(e) => setUpcomingStatusFilter(e.target.value)}
              aria-label="Filter upcoming appointments by status"
              className="clinical-input !w-auto !py-2 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Cancelled">Cancelled</option>
            </SelectMenu>
          </div>

          {filteredUpcomingAppointments.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted">
              {upcomingAppointments.length === 0
                ? 'No appointments scheduled in the next 14 days.'
                : 'No upcoming appointments match your search or status filter.'}
            </div>
          ) : (
            <div className="divide-y divide-line">
              {filteredUpcomingAppointments.map((item) => {
                const apptId = item.appointment_id ?? item.id ?? 0
                return (
                  <div
                    key={apptId}
                    className="flex flex-col gap-4 p-5 transition-colors duration-150 hover:bg-tint-soft lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">
                          {item.patient_name}
                        </span>
                        {item.mrn && (
                          <span className="rounded-[6px] border border-line bg-tint-soft px-2 py-0.5 font-mono text-xs font-medium text-muted">
                            {item.mrn}
                          </span>
                        )}
                        <StatusBadge label={item.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                        <span className="inline-flex items-center gap-1 font-medium text-ink">
                          <Calendar className="h-3.5 w-3.5 text-muted-icon" strokeWidth={1.5} />
                          {formatDateTime(item.slot_start)}
                        </span>
                        {item.reason && (
                          <span>
                            Reason: {item.reason}
                          </span>
                        )}
                      </div>
                      {item.notice_message && (
                        <p className="text-xs text-status-warning">
                          Notice: {item.notice_message}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.status === 'Pending' && (
                        <button
                          type="button"
                          disabled={updatingApptId === apptId}
                          onClick={() => handleStatusUpdate(apptId, 'Confirmed')}
                          className="btn-primary !px-3 !py-1.5 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Confirm
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditAppointment(item)}
                        className="btn-secondary !px-3 !py-1.5 text-xs"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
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
                        <FileHeart className="h-3.5 w-3.5" strokeWidth={1.5} />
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

      {/* TAB 1B: DOCTOR SELF-SERVICE SLOT AVAILABILITY TIMETABLE */}
      {activeTab === 'slots' && (
        <WeeklySlotTimetable
          workingHours={workingHours}
          deletingWhId={deletingWhId}
          onOpenTimetableEditor={openTimetableEditor}
          onEditSingleRule={openEditWorkingHour}
          onDeleteRule={handleDeleteWorkingHour}
        />
      )}

      {/* TAB 2: VERIFIED EHR EDITOR */}
      {activeTab === 'ehr' && (
        <div className="space-y-6">
          {/* Patient Context & Existing Chart (Top) */}
          <div className="clinical-card p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Patient Chart Summary
              </h2>
              <p className="mt-0.5 text-xs text-muted">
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

            {ehrLoading ? (
              <div className="space-y-3">
                <div className="animate-skeleton-tint h-20 rounded-[10px]" />
                <div className="animate-skeleton-tint h-14 rounded-[10px]" />
              </div>
            ) : patientEhr ? (
              <div className="space-y-4">
                <div className="rounded-[10px] border border-line bg-tint-soft p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-ink">
                      {patientEhr.full_name ||
                        selectedPatientLabel ||
                        `Patient #${patientEhr.patient_id}`}
                    </span>
                    <span className="font-mono text-xs font-medium text-brand">
                      {patientEhr.mrn || `PT-${patientEhr.patient_id}`}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted">
                    <span>Blood: {patientEhr.blood_group || '—'}</span>
                    <span>·</span>
                    <span>Gender: {patientEhr.gender || '—'}</span>
                  </div>
                  {patientEhr.allergies && (
                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-[6px] border border-status-danger bg-status-danger px-2.5 py-1 text-xs font-semibold text-surface">
                      <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Allergies: {patientEhr.allergies}
                    </div>
                  )}
                </div>

                {/* Recent Diagnoses & Prescriptions side-by-side in full-width summary */}
                <div className="grid gap-4 md:grid-cols-2">
                {/* Recent Diagnoses */}
                <div>
                  <div className="mb-2 text-xs font-medium text-muted">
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
                            className="rounded-[10px] border border-line p-3 text-xs"
                          >
                            <span className="font-mono font-semibold text-brand">
                              {d.icd_code}
                            </span>{' '}
                            — {d.diagnosis_description}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted">
                        No prior diagnoses loaded.
                      </p>
                    )
                  })()}
                </div>

                {/* Recent Prescriptions */}
                <div>
                  <div className="mb-2 text-xs font-medium text-muted">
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
                            className="rounded-[10px] border border-line p-3 text-xs"
                          >
                            <span className="font-semibold text-ink">
                              {p.medication}
                            </span>{' '}
                            ({p.dosage}) · {p.frequency} · {p.duration}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted">
                        No prior prescriptions loaded.
                      </p>
                    )
                  })()}
                </div>
                </div>
              </div>
            ) : (
              <div className="rounded-[10px] border border-dashed border-line p-6 text-center text-xs text-muted">
                Select a patient from Today&apos;s Queue or enter a Patient ID
                above to view and author their verified EHR.
              </div>
            )}
          </div>

          {/* Physician-Only Verified EHR Form (Bottom) */}
          <div className="clinical-card p-6">
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                    Author Verified Clinical Encounter
                  </h2>
                  <StatusBadge label="Physician Only" variant="emerald" />
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  Signed by {user.full_name} · View staff-recorded vitals &amp; author
                  ICD-10 diagnosis, prescription &amp; post-care instructions
                </p>
              </div>
              <AnimatedWritingDoctor
                isWriting={isWritingNotes}
                doctorName={profileUser.full_name}
              />
            </div>

            <form onSubmit={handleSaveEhr} className="space-y-5">
              {/* Patient & Appointment ID */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="clinical-label">
                    Patient ID <span className="text-status-danger">*</span>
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
                  <label className="clinical-label">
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

              {/* Read-Only Vitals (Recorded by Medical Staff) */}
              <div className="rounded-[10px] border border-line bg-tint p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
                    <HeartPulse className="h-4 w-4 text-brand" strokeWidth={1.5} />
                    Latest Patient Vitals (Read-Only)
                  </div>
                  <StatusBadge label="Recorded by Medical Staff" variant="slate" />
                </div>
                {(() => {
                  const latestV =
                    patientEhr?.latest_vitals ?? patientEhr?.vitals?.[0] ?? null
                  if (!latestV) {
                    return (
                      <p className="text-xs text-muted">
                        No intake vitals recorded by Medical Staff for this patient yet.
                      </p>
                    )
                  }
                  return (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                        <div className="rounded-[6px] border border-line bg-surface px-3 py-2">
                          <div className="text-xs text-muted">
                            Blood Pressure
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
                            {latestV.bp_sys}/{latestV.bp_dia}
                            <span className="ml-1 text-xs font-normal text-muted">
                              mmHg
                            </span>
                          </div>
                        </div>
                        <div className="rounded-[6px] border border-line bg-surface px-3 py-2">
                          <div className="text-xs text-muted">
                            Heart Rate
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
                            {latestV.heart_rate ?? '—'}
                            <span className="ml-1 text-xs font-normal text-muted">
                              bpm
                            </span>
                          </div>
                        </div>
                        <div className="rounded-[6px] border border-line bg-surface px-3 py-2">
                          <div className="text-xs text-muted">
                            Temp
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
                            {latestV.temp ?? '—'}
                            <span className="ml-1 text-xs font-normal text-muted">
                              °C
                            </span>
                          </div>
                        </div>
                        <div className="rounded-[6px] border border-line bg-surface px-3 py-2">
                          <div className="text-xs text-muted">
                            SpO2
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-ink tabular-nums">
                            {latestV.spo2 ?? '—'}%
                          </div>
                        </div>
                        <div className="rounded-[6px] border border-line bg-surface px-3 py-2">
                          <div className="text-xs text-muted">
                            Wt / Ht
                          </div>
                          <div className="mt-0.5 text-xs font-semibold text-ink tabular-nums">
                            {latestV.weight ? `${latestV.weight}kg` : '—'}
                            {latestV.height ? ` / ${latestV.height}cm` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-xs text-muted">
                        {latestV.recorded_by_name || 'Medical Staff'} ·{' '}
                        {formatDateTime(latestV.recorded_at ?? latestV.created_at)}
                        {latestV.notes ? ` · Note: ${latestV.notes}` : ''}
                      </div>
                    </div>
                  )
                })()}
              </div>

              {/* ICD-10 Diagnosis */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="clinical-label">
                    ICD-10 Code <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.icd_code}
                    onChange={(e) =>
                      updateEhrField({ icd_code: e.target.value })
                    }
                    placeholder="e.g., J06.9"
                    className="clinical-input font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="clinical-label">
                    Diagnosis Description <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.diagnosis_description}
                    onChange={(e) =>
                      updateEhrField({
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
                  <label className="clinical-label">
                    Medication <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.medication}
                    onChange={(e) =>
                      updateEhrField({ medication: e.target.value })
                    }
                    placeholder="Amoxicillin"
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="clinical-label">
                    Dosage <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.dosage}
                    onChange={(e) =>
                      updateEhrField({ dosage: e.target.value })
                    }
                    placeholder="500 mg"
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="clinical-label">
                    Frequency <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.frequency}
                    onChange={(e) =>
                      updateEhrField({ frequency: e.target.value })
                    }
                    placeholder="BID (Twice daily)"
                    className="clinical-input"
                  />
                </div>
                <div>
                  <label className="clinical-label">
                    Duration <span className="text-status-danger">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={ehrForm.duration}
                    onChange={(e) =>
                      updateEhrField({ duration: e.target.value })
                    }
                    placeholder="7 days"
                    className="clinical-input"
                  />
                </div>
              </div>

              {/* Post-Care Instructions */}
              <div>
                <label className="clinical-label">
                  Post-Care Instructions <span className="text-status-danger">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  value={ehrForm.instructions}
                  onChange={(e) =>
                    updateEhrField({ instructions: e.target.value })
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
                  <FileCheck2 className="h-4 w-4" strokeWidth={1.5} />
                  {ehrSaving ? 'Saving Verified EHR...' : 'Sign & Save EHR Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3A: PATIENT CALLBACKS & ALERTS */}
      {activeTab === 'callbacks' && (
        <div className="clinical-card p-6">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PhoneForwarded className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Patient Callbacks &amp; Alerts
              </h2>
            </div>
            <StatusBadge
              label={`${openEscalations.length} Open`}
              variant={openEscalations.length > 0 ? 'red' : 'emerald'}
            />
          </div>

          {escalations.length === 0 ? (
            <p className="text-xs text-muted">
              No callback requests recorded.
            </p>
          ) : (
            <div className="space-y-3.5">
              {escalations.map((esc) => {
                const isResolved = esc.status.toLowerCase() === 'resolved'
                return (
                  <div
                    key={esc.id}
                    className="space-y-3 rounded-[10px] border border-line bg-tint-soft p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-semibold text-ink">
                          {esc.patient_name || `Request #${esc.id}`}
                        </span>
                        {esc.mrn && (
                          <span className="ml-2 font-mono text-xs text-muted">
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
                    <p className="text-xs text-ink">{esc.reason}</p>
                    {esc.created_at && (
                      <div className="text-xs text-muted">
                        Raised: {formatDateTime(esc.created_at)}
                      </div>
                    )}

                    {isResolved ? (
                      esc.resolution_note && (
                        <div className="rounded-[6px] border border-line bg-tint px-3 py-2 text-xs text-ink">
                          <span className="font-semibold text-brand">Resolution: </span>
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
      )}

      {/* TAB 3B: CARE GUIDELINE APPROVALS */}
      {activeTab === 'guidelines' && (
        <div className="clinical-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-tint px-6 py-4">
            <span className="text-xs font-medium text-brand">
              Doctor-Approved Clinical Knowledge
            </span>
            <StatusBadge
              label={`${unapprovedGuidelines.length} Awaiting Approval`}
              variant={unapprovedGuidelines.length > 0 ? 'amber' : 'emerald'}
            />
          </div>

          <div className="p-6">
            <div className="mb-4 flex items-center gap-2">
              <BookOpenCheck className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
              <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Care Guideline Approvals
              </h2>
            </div>

            {unapprovedGuidelines.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-line p-6 text-center text-xs text-muted">
                All Doctor Care-Guidelines in the knowledge base are approved.
              </div>
            ) : (
              <div className="space-y-3.5">
                {unapprovedGuidelines.map((doc) => {
                  const docId = doc.doc_id ?? doc.id ?? 0
                  return (
                    <div
                      key={docId}
                      className="space-y-2.5 rounded-[10px] border border-line bg-tint-soft p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-ink">
                            {doc.title}
                          </div>
                          <div className="mt-0.5 text-xs text-muted">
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
                      <p className="line-clamp-3 text-xs leading-relaxed text-muted">
                        {doc.content}
                      </p>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingGuideline(doc)}
                          className="btn-secondary !px-3.5 !py-2 text-xs"
                        >
                          <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Open
                        </button>
                        <button
                          type="button"
                          disabled={approvingDocId === docId}
                          onClick={() => handleApproveGuideline(docId)}
                          className="btn-primary !px-3.5 !py-2 text-xs"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4">
          <div className="clinical-card animate-modal-in floating-layer w-full max-w-md p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-brand" strokeWidth={1.5} />
                <h3 className="text-base font-semibold tracking-[-0.02em] text-brand">
                  Edit Scheduled Appointment
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-[6px] px-2 py-0.5 text-xs font-medium text-muted transition-colors duration-150 hover:bg-status-danger hover:text-surface"
              >
                Close
              </button>
            </div>

            <p className="mt-2 text-xs text-muted">
              Patient:{' '}
              <span className="font-medium text-ink">{editTarget.patient_name}</span>
              {editTarget.mrn ? ` (${editTarget.mrn})` : ''}
            </p>

            <form onSubmit={handleSaveEditedAppointment} className="mt-4 space-y-4">
              <div>
                <label className="clinical-label">
                  Date &amp; Time <span className="text-status-danger">*</span>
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
                <label className="clinical-label">
                  Status <span className="text-status-danger">*</span>
                </label>
                <SelectMenu
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="clinical-input"
                >
                  <option value="Pending">Pending</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Cancelled">Cancelled</option>
                </SelectMenu>
              </div>

              <div>
                <label className="clinical-label">
                  Visit Reason <span className="text-status-danger">*</span>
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
                <label className="clinical-label">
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
                  className="btn-danger-hover"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4">
          <div className="clinical-card animate-modal-in floating-layer w-full max-w-md p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-status-warning" strokeWidth={1.5} />
                <h3 className="text-base font-semibold tracking-[-0.02em] text-brand">
                  Resolve Scheduling Conflict
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="rounded-[6px] px-2 py-0.5 text-xs font-medium text-muted transition-colors duration-150 hover:bg-status-danger hover:text-surface"
              >
                Close
              </button>
            </div>

            <p className="mt-2 text-xs text-muted">
              Patient:{' '}
              <span className="font-medium text-ink">{resolveTarget.patient_name}</span>{' '}
              · Slot: {formatDateTime(resolveTarget.slot_start)}
            </p>

            <form
              onSubmit={handleDoctorResolveSubmit}
              className="mt-4 space-y-4"
            >
              <div>
                <label className="clinical-label">
                  Resolution Action
                </label>
                <SelectMenu
                  value={resolveAction}
                  onChange={(e) =>
                    setResolveAction(e.target.value as 'cancel' | 'move')
                  }
                  className="clinical-input"
                >
                  <option value="move">Move to New Slot</option>
                  <option value="cancel">Cancel Appointment</option>
                </SelectMenu>
              </div>

              {resolveAction === 'move' && (
                <div>
                  <label className="clinical-label">
                    New Slot Date &amp; Time <span className="text-status-danger">*</span>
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
                <label className="clinical-label">
                  Notice Reason for Patient <span className="text-status-danger">*</span>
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
                  className="btn-danger-hover"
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4"
            onClick={() => setViewingGuideline(null)}
          >
            <div
              className="clinical-card animate-modal-in floating-layer flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <BookOpenCheck className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                    <h3 className="text-base font-semibold tracking-[-0.02em] text-brand">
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
                  <div className="mt-1 text-xs text-muted">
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
                  className="btn-danger-hover !px-2.5 !py-1 text-xs shrink-0"
                >
                  Close
                </button>
              </div>

              <div className="flex-1 overflow-y-auto bg-tint-soft px-6 py-5">
                <div className="rounded-[10px] border border-line bg-surface p-5">
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink">
                    {viewingGuideline.content?.trim()
                      ? viewingGuideline.content
                      : 'No guideline text stored for this document.'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-line bg-surface px-6 py-4">
                <span className="text-xs text-muted">
                  Review the full clinical content before publishing to the Post-Care AI Guide.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewingGuideline(null)}
                    className="btn-danger-hover !px-4 !py-2 text-xs"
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
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4"
          onClick={() => setWhModalOpen(false)}
        >
          <div
            className="clinical-card animate-modal-in floating-layer w-full max-w-lg p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-brand" strokeWidth={1.5} />
                <h3 className="text-base font-semibold tracking-[-0.02em] text-brand">
                  {editingWh ? 'Edit Slot Hours' : 'Add Consultation Slot Hours'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWhModalOpen(false)}
                className="rounded-[6px] px-2 py-0.5 text-xs font-medium text-muted transition-colors duration-150 hover:bg-status-danger hover:text-surface"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveWorkingHours} className="mt-4 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-muted">
                    {editingWh ? 'Day of Week' : 'Select Day(s)'}{' '}
                    <span className="text-status-danger">*</span>
                  </label>
                  {!editingWh && (
                    <div className="flex gap-1.5 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => setWhSelectedDays([0, 1, 2, 3, 4])}
                        className="rounded-[6px] border border-line px-2 py-0.5 text-muted hover:bg-tint hover:text-brand"
                      >
                        Mon&ndash;Fri
                      </button>
                      <button
                        type="button"
                        onClick={() => setWhSelectedDays([0, 1, 2, 3, 4, 5])}
                        className="rounded-[6px] border border-line px-2 py-0.5 text-muted hover:bg-tint hover:text-brand"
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
                        className={`rounded-[6px] border px-2 py-2 text-xs font-medium transition-colors duration-150 ${
                          selected
                            ? 'border-brand bg-brand text-surface'
                            : 'border-line bg-surface text-ink hover:border-accent hover:bg-tint-soft'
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
                  <label className="clinical-label">
                    Start Time <span className="text-status-danger">*</span>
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
                  <label className="clinical-label">
                    End Time <span className="text-status-danger">*</span>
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
                <label className="clinical-label">
                  Slot Duration <span className="text-status-danger">*</span>
                </label>
                <SelectMenu
                  value={whSlotMinutes}
                  onChange={(e) => setWhSlotMinutes(Number(e.target.value))}
                  className="clinical-input"
                >
                  <option value={15}>15 minutes per slot</option>
                  <option value={20}>20 minutes per slot</option>
                  <option value={30}>30 minutes per slot</option>
                  <option value={45}>45 minutes per slot</option>
                  <option value={60}>60 minutes per slot</option>
                </SelectMenu>
                <p className="mt-1.5 text-xs text-muted">
                  Preview:{' '}
                  <span className="font-semibold text-brand">
                    {countGeneratedSlots(whStartTime, whEndTime, whSlotMinutes)} bookable slots
                  </span>{' '}
                  per selected day.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setWhModalOpen(false)}
                  className="btn-danger-hover"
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

      <TimetableSetupModal
        open={timetableModalOpen}
        drafts={timetableDrafts}
        saving={savingTimetable}
        onClose={() => setTimetableModalOpen(false)}
        onChangeDrafts={setTimetableDrafts}
        onSave={handleSaveTimetable}
      />
    </AppShell>
  )
}
