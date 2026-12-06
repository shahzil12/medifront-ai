import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import {
  AlertOctagon,
  AlertTriangle,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  Clock,
  Droplets,
  FileHeart,
  FileText,
  HeartPulse,
  Info,
  MessageSquareHeart,
  PhoneCall,
  Pill,
  Send,
  ShieldAlert,
  Stethoscope,
  Thermometer,
  User as UserIcon,
  Wind,
  XCircle,
} from 'lucide-react'
import {
  clinicalApi,
  extractErrorMessage,
  ragApi,
  schedulingApi,
} from '../api/client'
import { AppShell, type NavItem } from '../components/AppShell'
import { MyProfilePanel } from '../components/MyProfilePanel'
import { PortalHeroBanner } from '../components/PortalHeroBanner'
import { StatusBadge } from '../components/StatusBadge'
import type {
  Appointment,
  DoctorSummary,
  EHRRecord,
  RagChatResponse,
  TimeSlot,
  User,
} from '../types'
import {
  formatDateTime,
  formatSlotTime,
  getDoctorPhoto,
  getTodayIsoDate,
} from '../utils/format'

interface PatientPortalProps {
  user: User
  onLogout: () => void
}

interface ChatMessage {
  id: string
  sender: 'user' | 'assistant'
  text: string
  citations?: RagChatResponse['citations']
  escalated?: boolean
  refusal?: boolean
  greeting?: boolean
  noGroundedAnswer?: boolean
  disclaimer?: string
  timestamp: string
}

const EDUCATIONAL_DISCLAIMER =
  'Educational post-care guidance only — not a substitute for professional medical diagnosis or physician care. Conversations are saved and may be reviewed by clinic staff and your treating Doctor.'

export const PatientPortal: React.FC<PatientPortalProps> = ({
  user,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<string>('appointments')
  const [isRefreshing, setIsRefreshing] = useState(false)

  // Appointments & Booking state
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [doctors, setDoctors] = useState<DoctorSummary[]>([])
  const [selectedDoctorId, setSelectedDoctorId] = useState<number | ''>('')
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIsoDate())
  const [slots, setSlots] = useState<TimeSlot[]>([])
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [slotsError, setSlotsError] = useState<string | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<string>('')
  const [bookingReason, setBookingReason] = useState('')
  const [bookingLoading, setBookingLoading] = useState(false)
  const [bookingFeedback, setBookingFeedback] = useState<{
    type: 'success' | 'error' | 'conflict'
    message: string
  } | null>(null)
  const [appointmentsFeedback, setAppointmentsFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)
  const [cancellingId, setCancellingId] = useState<number | null>(null)
  const chatEndRef = useRef<HTMLDivElement | null>(null)
  const hasInteractedChatRef = useRef(false)

  // EHR state
  const [ehr, setEhr] = useState<EHRRecord | null>(null)
  const [ehrLoading, setEhrLoading] = useState(false)
  const [ehrNotice, setEhrNotice] = useState<string | null>(null)

  // Patient Profile display state synced via MyProfilePanel
  const [profileUser, setProfileUser] = useState<User>(user)

  // Post-Care AI state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: `Hello ${user.full_name}. Ask any post-care recovery question grounded in MediFront's doctor-approved clinical guidelines.`,
      citations: [],
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    },
  ])
  const [chatInput, setChatInput] = useState('')
  const [chatSending, setChatSending] = useState(false)
  const [chatSessionId, setChatSessionId] = useState<number | undefined>(undefined)
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({})

  // Staff Callback Escalation state
  const [showEscalateModal, setShowEscalateModal] = useState(false)
  const [escalateReason, setEscalateReason] = useState('')
  const [escalating, setEscalating] = useState(false)
  const [escalateFeedback, setEscalateFeedback] = useState<string | null>(null)

  const loadAppointmentsAndDoctors = useCallback(async () => {
    const [apptsRes, docsRes] = await Promise.allSettled([
      schedulingApi.getMyAppointments(),
      schedulingApi.getDoctors(),
    ])
    if (apptsRes.status === 'fulfilled') {
      setAppointments(apptsRes.value)
    }
    if (docsRes.status === 'fulfilled') {
      setDoctors(docsRes.value)
      if (docsRes.value.length > 0) {
        const firstId = docsRes.value[0].doctor_id ?? docsRes.value[0].id ?? ''
        setSelectedDoctorId((prev) => (prev === '' ? firstId : prev))
      }
    }
  }, [])

  const loadEhr = useCallback(async () => {
    if (!user.patient_id) {
      setEhr(null)
      setEhrNotice('No patient profile linked to this account yet.')
      return
    }
    setEhrLoading(true)
    setEhrNotice(null)
    try {
      const record = await clinicalApi.getEhr(user.patient_id)
      setEhr(record)
    } catch (err) {
      setEhr(null)
      setEhrNotice(
        extractErrorMessage(
          err,
          'No verified EHR records are currently on file for your profile.'
        )
      )
    } finally {
      setEhrLoading(false)
    }
  }, [user.patient_id])

  const loadChatHistory = useCallback(async () => {
    try {
      const sessions = await ragApi.getChatHistory()
      if (hasInteractedChatRef.current) return
      if (sessions.length > 0) {
        const latest = sessions[0]
        setChatSessionId(latest.session_id)
        if (latest.messages && latest.messages.length > 0) {
          setChatMessages(
            latest.messages.map((m) => ({
              id: `db-${m.message_id}`,
              sender: m.role,
              text: m.content,
              citations: m.citations ?? [],
              noGroundedAnswer: m.role === 'assistant' && !m.grounded,
              escalated: m.content.startsWith('EMERGENCY ALERT:'),
              refusal:
                m.role === 'assistant' &&
                (m.citations ?? []).some((c) => c.includes('FR-PCG-04')),
              greeting:
                m.role === 'assistant' &&
                /^hi\s+.+\s+how can i help you\?$/i.test(m.content.trim()),
              disclaimer: m.disclaimer ?? undefined,
              timestamp: new Date(m.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
            }))
          )
        }
      }
    } catch {
      // Preserve default welcome state if history unavailable
    }
  }, [])

  const refreshAll = useCallback(async () => {
    setIsRefreshing(true)
    try {
      await Promise.all([loadAppointmentsAndDoctors(), loadEhr()])
    } finally {
      setIsRefreshing(false)
    }
  }, [loadAppointmentsAndDoctors, loadEhr])

  useEffect(() => {
    void refreshAll()
  }, [refreshAll])

  useEffect(() => {
    void loadChatHistory()
  }, [loadChatHistory])

  // Fetch available slots when doctor or date changes
  const fetchSlots = useCallback(async (docId: number, dateStr: string) => {
    setSlotsLoading(true)
    setSlotsError(null)
    setSelectedSlot('')
    try {
      const data = await schedulingApi.getSlots(docId, dateStr)
      setSlots(data)
    } catch (err) {
      setSlots([])
      setSlotsError(
        extractErrorMessage(err, 'Unable to load available time slots.')
      )
    } finally {
      setSlotsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (typeof selectedDoctorId === 'number' && selectedDate) {
      void fetchSlots(selectedDoctorId, selectedDate)
    }
  }, [selectedDoctorId, selectedDate, fetchSlots])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages, chatSending])

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (typeof selectedDoctorId !== 'number' || !selectedSlot) return
    setBookingLoading(true)
    setBookingFeedback(null)
    try {
      await schedulingApi.bookAppointment({
        doctor_id: selectedDoctorId,
        slot_start: selectedSlot,
        reason: bookingReason.trim() || 'General Consultation',
        channel: 'Web',
      })
      setBookingFeedback({
        type: 'success',
        message:
          'Appointment booked successfully! Check My Appointments for confirmation details.',
      })
      setBookingReason('')
      setSelectedSlot('')
      await Promise.all([
        loadAppointmentsAndDoctors(),
        fetchSlots(selectedDoctorId, selectedDate),
      ])
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setBookingFeedback({
          type: 'conflict',
          message: extractErrorMessage(
            err,
            'Slot Conflict (409): This slot was just booked or conflicts with an existing appointment. Slots have been refreshed.'
          ),
        })
        await fetchSlots(selectedDoctorId, selectedDate)
      } else {
        setBookingFeedback({
          type: 'error',
          message: extractErrorMessage(err, 'Failed to book appointment.'),
        })
      }
    } finally {
      setBookingLoading(false)
    }
  }

  const handleCancelAppointment = async (appointmentId: number) => {
    setCancellingId(appointmentId)
    setAppointmentsFeedback(null)
    try {
      await schedulingApi.cancelAppointment(appointmentId)
      setAppointmentsFeedback({
        type: 'success',
        message: 'Appointment cancelled successfully.',
      })
      await loadAppointmentsAndDoctors()
    } catch (err) {
      setAppointmentsFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'Could not cancel appointment.'),
      })
    } finally {
      setCancellingId(null)
    }
  }

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = chatInput.trim()
    if (!trimmed || chatSending) return

    hasInteractedChatRef.current = true
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    }
    setChatMessages((prev) => [...prev, userMsg])
    setChatInput('')
    setChatSending(true)

    try {
      const res = await ragApi.chat(trimmed, chatSessionId)
      if (res.session_id) {
        setChatSessionId(res.session_id)
      }
      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        sender: 'assistant',
        text: res.reply,
        citations: res.citations ?? [],
        escalated: res.escalated,
        refusal: res.refusal,
        greeting: res.greeting,
        noGroundedAnswer: res.no_grounded_answer,
        disclaimer: res.greeting ? undefined : res.disclaimer,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      }
      setChatMessages((prev) => [...prev, assistantMsg])
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'assistant',
          text: extractErrorMessage(
            err,
            'Unable to reach the Grounded Post-Care AI service.'
          ),
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ])
    } finally {
      setChatSending(false)
    }
  }

  const handleNewChatSession = async () => {
    hasInteractedChatRef.current = true
    try {
      const created = await ragApi.startNewChatSession()
      setChatSessionId(created.session_id)
    } catch {
      setChatSessionId(undefined)
    }
    setChatMessages([
      {
        id: `welcome-${Date.now()}`,
        sender: 'assistant',
        text: `Hello ${user.full_name}. Ask any post-care recovery question grounded in MediFront's doctor-approved clinical guidelines.`,
        citations: [],
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ])
  }

  const handleEscalateSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!escalateReason.trim()) return
    setEscalating(true)
    setEscalateFeedback(null)
    try {
      await ragApi.escalate(escalateReason.trim(), chatSessionId)
      setEscalateFeedback(
        'Staff callback request logged. A clinical team member will follow up shortly.'
      )
      setEscalateReason('')
      setTimeout(() => {
        setShowEscalateModal(false)
        setEscalateFeedback(null)
      }, 1600)
    } catch (err) {
      setEscalateFeedback(
        extractErrorMessage(err, 'Failed to submit callback request.')
      )
    } finally {
      setEscalating(false)
    }
  }

  const upcomingCount = useMemo(
    () =>
      appointments.filter(
        (a) =>
          !['cancelled', 'completed', 'no-show', 'no show'].includes(
            a.status.toLowerCase()
          )
      ).length,
    [appointments]
  )

  const noticesCount = useMemo(
    () => appointments.filter((a) => Boolean(a.notice_message)).length,
    [appointments]
  )

  const navItems: NavItem[] = [
    {
      id: 'appointments',
      label: 'My Appointments',
      icon: Calendar,
      badge: upcomingCount || undefined,
    },
    { id: 'book', label: 'Book Appointment', icon: CalendarPlus },
    { id: 'ehr', label: 'Verified EHR', icon: FileHeart },
    { id: 'ai', label: 'Post-Care AI Guide', icon: MessageSquareHeart },
    { id: 'profile', label: 'My Profile', icon: UserIcon },
  ]

  // Normalize EHR fields across possible API structures
  const latestVitals = useMemo(() => {
    if (!ehr) return null
    if (ehr.latest_vitals) return ehr.latest_vitals
    if (ehr.vitals && ehr.vitals.length > 0) return ehr.vitals[0]
    if (ehr.entries && ehr.entries.length > 0) return ehr.entries[0]
    return null
  }, [ehr])

  const diagnosesList = useMemo(() => {
    if (!ehr) return []
    if (ehr.diagnoses && ehr.diagnoses.length > 0) return ehr.diagnoses
    if (ehr.entries) {
      return ehr.entries
        .filter((item) => item.icd_code || item.diagnosis_description)
        .map((item, idx) => ({
          id: item.id ?? idx,
          icd_code: item.icd_code ?? '—',
          diagnosis_description: item.diagnosis_description ?? '—',
          diagnosed_at: item.created_at,
          doctor_name: item.doctor_name,
        }))
    }
    return []
  }, [ehr])

  const prescriptionsList = useMemo(() => {
    if (!ehr) return []
    if (ehr.prescriptions && ehr.prescriptions.length > 0)
      return ehr.prescriptions
    if (ehr.entries) {
      return ehr.entries
        .filter((item) => item.medication)
        .map((item, idx) => ({
          id: item.id ?? idx,
          medication: item.medication ?? '—',
          dosage: item.dosage ?? '—',
          frequency: item.frequency ?? '—',
          duration: item.duration ?? '—',
          instructions: item.instructions,
          prescribed_at: item.created_at,
          doctor_name: item.doctor_name,
        }))
    }
    return []
  }, [ehr])

  const postCareInstructions = useMemo(() => {
    if (!ehr) return null
    if (ehr.post_care_instructions) return ehr.post_care_instructions
    if (ehr.instructions) return ehr.instructions
    const entryInstr = ehr.entries?.find((e) => e.instructions)?.instructions
    return entryInstr ?? null
  }, [ehr])

  const pageMeta: Record<string, { title: string; subtitle: string }> = {
    appointments: {
      title: 'Patient Health Portal',
      subtitle: 'Manage scheduled visits, doctor notices, and visit history',
    },
    book: {
      title: 'Book an Appointment',
      subtitle: 'Select a PMC-verified specialist and real-time available slot',
    },
    ehr: {
      title: 'Verified Medical Records',
      subtitle: 'Read-only physician-signed vitals, diagnoses, and prescriptions',
    },
    ai: {
      title: 'Grounded Post-Care AI Guide',
      subtitle: 'Educational recovery guidance with strict source citations',
    },
  }

  return (
    <AppShell
      user={user}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      onLogout={onLogout}
      onRefresh={refreshAll}
      isRefreshing={isRefreshing}
      pageTitle={pageMeta[activeTab]?.title ?? 'Patient Portal'}
      pageSubtitle={pageMeta[activeTab]?.subtitle}
    >
      <PortalHeroBanner
        imageSrc="/images/hero-consultation.jpg"
        imageAlt="MediFront Outpatient Consultation"
        badge={
          ehr?.mrn || user.mrn
            ? `Patient Portal · ${ehr?.mrn || user.mrn}`
            : 'Patient Portal'
        }
        title={`Welcome back, ${profileUser.full_name}`}
        subtitle="Schedule verified outpatient visits, review your signed EHR vitals, and ask grounded post-care recovery questions."
        actions={
          <div className="flex flex-wrap gap-2">
            {activeTab !== 'book' && (
              <button
                type="button"
                onClick={() => setActiveTab('book')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-[#1B3B35] shadow-sm transition hover:bg-emerald-50"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Book Visit
              </button>
            )}
            {activeTab !== 'ai' && (
              <button
                type="button"
                onClick={() => setActiveTab('ai')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <MessageSquareHeart className="h-3.5 w-3.5" />
                Post-Care AI
              </button>
            )}
          </div>
        }
      />

      {/* Top KPI Row */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Upcoming Visits</span>
            <Calendar className="h-4 w-4 text-[#1B3B35]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {upcomingCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {appointments.length} total recorded appointments
          </div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Medical Record (MRN)</span>
            <FileHeart className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-mono text-xl font-bold text-slate-900">
            {ehr?.mrn || user.mrn || 'Pending Sync'}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Blood Group: {ehr?.blood_group || profileUser.blood_group || 'Not specified'}
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="font-semibold text-[#1B3B35] hover:underline"
            >
              Edit Profile
            </button>
          </div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Clinic Notices</span>
            <AlertTriangle className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {noticesCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Reschedule or physician alerts
          </div>
        </div>

        <div className="clinical-card p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Verified Physicians</span>
            <Stethoscope className="h-4 w-4 text-[#0F3D2E]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {doctors.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Available for web scheduling
          </div>
        </div>
      </div>

      {/* TAB 1: MY APPOINTMENTS */}
      {activeTab === 'appointments' && (
        <div className="space-y-6">
          <div className="clinical-card p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  My Appointments
                </h2>
                <p className="text-xs text-slate-500">
                  Real-time status tracking and schedule change notifications
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('book')}
                className="btn-primary text-xs"
              >
                <CalendarPlus className="h-4 w-4" />
                Book New Visit
              </button>
            </div>

            {appointmentsFeedback && (
              <div
                className={`mb-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
                  appointmentsFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {appointmentsFeedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{appointmentsFeedback.message}</span>
              </div>
            )}

            {appointments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E2E8F0] bg-[#F4F7F6]/60 p-10 text-center">
                <Calendar className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  No appointments scheduled yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Choose a verified physician and reserve a convenient time
                  slot.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('book')}
                  className="btn-primary mt-4 text-xs"
                >
                  Schedule Appointment
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {appointments.map((appt) => {
                  const id = appt.appointment_id ?? appt.id ?? 0
                  const statusLower = appt.status.toLowerCase()
                  const canCancel = ![
                    'cancelled',
                    'completed',
                    'no-show',
                    'no show',
                    'in consultation',
                  ].includes(statusLower)

                  return (
                    <div
                      key={id}
                      className="rounded-2xl border border-[#E2E8F0] bg-white p-4 transition hover:border-slate-300"
                    >
                      {appt.notice_message && (
                        <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          <div>
                            <span className="font-semibold">
                              Schedule Notice:{' '}
                            </span>
                            {appt.notice_message}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-start gap-3.5">
                          <img
                            src={getDoctorPhoto(appt.doctor_id, {
                              avatarUrl: appt.doctor_avatar_url,
                              gender: appt.doctor_gender,
                              fullName: appt.doctor_name,
                            })}
                            alt={appt.doctor_name || `Doctor #${appt.doctor_id ?? ''}`}
                            className="h-12 w-12 shrink-0 rounded-xl border border-[#E2E8F0] object-cover object-top"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-slate-900">
                                {appt.doctor_name || `Doctor #${appt.doctor_id}`}
                              </span>
                              <StatusBadge label={appt.status} />
                              {appt.is_late_standby && (
                                <StatusBadge
                                  label="Late / Standby"
                                  variant="amber"
                                />
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" />
                                {formatDateTime(appt.slot_start)}
                              </span>
                              {appt.doctor_specialty && (
                                <span>{appt.doctor_specialty}</span>
                              )}
                              {appt.channel && (
                                <span>Channel: {appt.channel}</span>
                              )}
                            </div>
                            {appt.reason && (
                              <p className="mt-1.5 text-xs text-slate-600">
                                <span className="font-medium text-slate-700">
                                  Reason:{' '}
                                </span>
                                {appt.reason}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {canCancel && (
                            <button
                              type="button"
                              disabled={cancellingId === id}
                              onClick={() => handleCancelAppointment(id)}
                              className="btn-secondary !px-3 !py-1.5 text-xs hover:border-[#EBD2D5] hover:text-[#8B2635]"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              {cancellingId === id ? 'Cancelling...' : 'Cancel'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BOOK APPOINTMENT */}
      {activeTab === 'book' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Verified Doctors Column */}
          <div className="clinical-card p-6 lg:col-span-5">
            <h2 className="text-base font-bold text-slate-900">
              1. Select Verified Physician
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              All physicians carry active PMC medical licensure.
            </p>

            <div className="mt-4 space-y-3">
              {doctors.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E2E8F0] p-6 text-center text-xs text-slate-500">
                  No verified doctors available right now.
                </div>
              ) : (
                doctors.map((doc, idx) => {
                  const docId = doc.doctor_id ?? doc.id ?? 0
                  const isSelected = selectedDoctorId === docId
                  const avatarSrc = `/images/doctor-${(idx % 3) + 1}.jpg`

                  return (
                    <button
                      key={docId}
                      type="button"
                      onClick={() => {
                        setSelectedDoctorId(docId)
                        setBookingFeedback(null)
                      }}
                      className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                        isSelected
                          ? 'border-[#1B3B35] bg-[#EEF4F2]/70 ring-1 ring-[#1B3B35]'
                          : 'border-[#E2E8F0] bg-white hover:border-slate-300'
                      }`}
                    >
                      <img
                        src={avatarSrc}
                        alt={doc.full_name}
                        className={`h-14 w-14 shrink-0 rounded-xl border object-cover object-top ${
                          isSelected ? 'border-[#1B3B35]' : 'border-[#E2E8F0]'
                        }`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-bold text-slate-900">
                            {doc.full_name}
                          </span>
                          <StatusBadge label="PMC Verified" variant="emerald" />
                        </div>
                        <div className="mt-0.5 text-xs font-medium text-slate-600">
                          {doc.specialty}
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-400">
                          License: {doc.pmc_license}
                        </div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>

          {/* Date, Slots & Confirmation Form */}
          <div className="clinical-card p-6 lg:col-span-7">
            <h2 className="text-base font-bold text-slate-900">
              2. Pick Date &amp; Time Slot
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Crossed-out slots are reserved or fall inside the clinic minimum
              notice window.
            </p>

            {bookingFeedback && (
              <div
                className={`mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
                  bookingFeedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : bookingFeedback.type === 'conflict'
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {bookingFeedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{bookingFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handleBookAppointment} className="mt-5 space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Preferred Date
                </label>
                <input
                  type="date"
                  min={getTodayIsoDate()}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="clinical-input max-w-xs"
                  required
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Available Slots
                  </label>
                  {slotsLoading && (
                    <span className="text-xs text-slate-400">
                      Loading slots...
                    </span>
                  )}
                </div>

                {slotsError ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
                    {slotsError}
                  </div>
                ) : slots.length === 0 && !slotsLoading ? (
                  <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F4F7F6]/60 p-6 text-center text-xs text-slate-500">
                    No slots returned for this physician on {selectedDate}. Try
                    another date.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                    {slots.map((slot) => {
                      const active = selectedSlot === slot.slot_start
                      return (
                        <button
                          key={slot.slot_start}
                          type="button"
                          disabled={!slot.is_available}
                          onClick={() => setSelectedSlot(slot.slot_start)}
                          title={
                            slot.is_available
                              ? 'Available'
                              : slot.reason || 'Unavailable'
                          }
                          className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                            !slot.is_available
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through'
                              : active
                                ? 'border-[#1B3B35] bg-[#1B3B35] text-white shadow-sm'
                                : 'border-[#E2E8F0] bg-white text-slate-700 hover:border-[#1B3B35] hover:bg-[#EEF4F2]/50'
                          }`}
                        >
                          {slot.label || formatSlotTime(slot.slot_start)}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Reason for Visit
                </label>
                <textarea
                  rows={3}
                  required
                  value={bookingReason}
                  onChange={(e) => setBookingReason(e.target.value)}
                  placeholder="Briefly describe symptoms, follow-up need, or post-care review..."
                  className="clinical-input"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-500">
                  {selectedSlot
                    ? `Selected: ${formatDateTime(selectedSlot)}`
                    : 'Select an available slot pill above'}
                </span>
                <button
                  type="submit"
                  disabled={
                    bookingLoading ||
                    typeof selectedDoctorId !== 'number' ||
                    !selectedSlot
                  }
                  className="btn-primary"
                >
                  <CalendarPlus className="h-4 w-4" />
                  {bookingLoading ? 'Confirming...' : 'Confirm Web Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: VERIFIED EHR (READ-ONLY) */}
      {activeTab === 'ehr' && (
        <div className="space-y-6">
          {ehrLoading ? (
            <div className="clinical-card p-10 text-center text-sm text-slate-500">
              Loading verified medical records...
            </div>
          ) : !ehr ? (
            <div className="clinical-card p-8 text-center">
              <FileHeart className="mx-auto h-9 w-9 text-slate-400" />
              <h3 className="mt-3 text-base font-bold text-slate-800">
                No Verified EHR Record Found
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {ehrNotice ||
                  'Your physician will populate your verified chart after your consultation.'}
              </p>
            </div>
          ) : (
            <>
              {/* Identity & Allergy Header */}
              <div className="clinical-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B3B35] text-white">
                      <FileHeart className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900">
                          {ehr.full_name || user.full_name}
                        </h2>
                        <StatusBadge label="Read-Only Verified EHR" variant="emerald" />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700">
                          MRN: {ehr.mrn || user.mrn || `PT-${ehr.patient_id}`}
                        </span>
                        {ehr.gender && <span>Gender: {ehr.gender}</span>}
                        {ehr.blood_group && (
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                            <Droplets className="h-3.5 w-3.5 text-[#0F3D2E]" />
                            Blood Group: {ehr.blood_group}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Allergy Alert Pill */}
                  <div>
                    {ehr.allergies &&
                    ehr.allergies.toLowerCase() !== 'none' ? (
                      <div className="inline-flex items-center gap-2 rounded-lg border border-[#EBD2D5] bg-[#FDF4F4] px-3 py-1.5 text-xs font-semibold text-[#8B2635]">
                        <ShieldAlert className="h-4 w-4 text-[#8B2635]" />
                        Allergies: {ehr.allergies}
                      </div>
                    ) : (
                      <StatusBadge
                        label={`Allergies: ${ehr.allergies || 'None Recorded'}`}
                        variant="emerald"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Vitals KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="clinical-card p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <span>Blood Pressure</span>
                    <HeartPulse className="h-4 w-4 text-[#0F3D2E]" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {latestVitals?.bp_sys && latestVitals?.bp_dia
                      ? `${latestVitals.bp_sys}/${latestVitals.bp_dia}`
                      : '—'}
                    <span className="ml-1 text-xs font-normal text-slate-500">
                      mmHg
                    </span>
                  </div>
                </div>

                <div className="clinical-card p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <span>Heart Rate</span>
                    <HeartPulse className="h-4 w-4 text-[#0F3D2E]" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {latestVitals?.heart_rate ?? '—'}
                    <span className="ml-1 text-xs font-normal text-slate-500">
                      bpm
                    </span>
                  </div>
                </div>

                <div className="clinical-card p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <span>Temperature</span>
                    <Thermometer className="h-4 w-4 text-slate-500" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {latestVitals?.temp ?? '—'}
                    <span className="ml-1 text-xs font-normal text-slate-500">
                      °C / °F
                    </span>
                  </div>
                </div>

                <div className="clinical-card p-5">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <span>SpO2 Saturation</span>
                    <Wind className="h-4 w-4 text-slate-500" />
                  </div>
                  <div className="mt-2 text-2xl font-bold text-slate-900">
                    {latestVitals?.spo2 ?? '—'}
                    <span className="ml-1 text-xs font-normal text-slate-500">
                      %
                    </span>
                  </div>
                </div>
              </div>

              {/* Diagnoses & Prescriptions */}
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="clinical-card p-6">
                  <div className="mb-4 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#1B3B35]" />
                    <h3 className="text-base font-bold text-slate-900">
                      ICD-10 Diagnoses
                    </h3>
                  </div>
                  {diagnosesList.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No ICD-10 diagnoses recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {diagnosesList.map((d, idx) => (
                        <div
                          key={d.id ?? idx}
                          className="rounded-xl border border-[#E2E8F0] bg-[#F4F7F6]/60 p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-[#1B3B35] px-2 py-0.5 font-mono text-xs font-semibold text-white">
                              {d.icd_code}
                            </span>
                            {d.diagnosed_at && (
                              <span className="text-[11px] text-slate-400">
                                {formatDateTime(d.diagnosed_at)}
                              </span>
                            )}
                          </div>
                          <p className="mt-2 text-sm font-medium text-slate-800">
                            {d.diagnosis_description}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="clinical-card p-6">
                  <div className="mb-4 flex items-center gap-2">
                    <Pill className="h-4 w-4 text-[#1B3B35]" />
                    <h3 className="text-base font-bold text-slate-900">
                      Prescriptions
                    </h3>
                  </div>
                  {prescriptionsList.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No active prescriptions recorded.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {prescriptionsList.map((rx, idx) => (
                        <div
                          key={rx.id ?? idx}
                          className="rounded-xl border border-[#E2E8F0] bg-[#F4F7F6]/60 p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {rx.medication}
                            </span>
                            <StatusBadge label={rx.dosage} variant="blue" />
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-600">
                            <span>Frequency: {rx.frequency}</span>
                            <span>Duration: {rx.duration}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Physician Post-Care Instructions */}
              <div className="clinical-card p-6">
                <h3 className="text-base font-bold text-slate-900">
                  Physician Post-Care Instructions
                </h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {postCareInstructions ||
                    'No special post-care instructions recorded yet.'}
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: GROUNDED POST-CARE AI */}
      {activeTab === 'ai' && (
        <div className="space-y-4">
          {/* Persistent Educational Disclaimer */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7DEC8] bg-[#FAF8F2] px-4 py-3 text-xs text-[#6B5016]">
            <div className="flex items-center gap-2.5">
              <Info className="h-4 w-4 shrink-0 text-[#7A5915]" />
              <span className="font-medium">{EDUCATIONAL_DISCLAIMER}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowEscalateModal(true)}
              className="btn-secondary !px-3 !py-1.5 text-xs"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Request Staff Callback
            </button>
          </div>

          <div className="clinical-card flex h-[560px] flex-col overflow-hidden">
            {/* Chat Header */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
              <div className="flex items-center gap-3">
                <img
                  src="/images/hero-care-team.jpg"
                  alt="MediFront Clinical Care Team"
                  className="h-10 w-10 shrink-0 rounded-xl border border-[#E2E8F0] object-cover"
                />
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    MediFront Grounded Post-Care Guide
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Answers strictly from doctor-approved clinical guidelines
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleNewChatSession}
                  className="btn-secondary !px-3 !py-1.5 text-xs"
                >
                  New Chat
                </button>
                <StatusBadge label="Verified Guide" variant="emerald" />
              </div>
            </div>

            {/* Messages Area */}
            <div className="flex-1 space-y-4 overflow-y-auto bg-[#F4F7F6]/50 p-5">
              {chatMessages.map((msg) => {
                const isSourcesOpen = Boolean(expandedCitations[msg.id])
                return (
                <div
                  key={msg.id}
                  className={`animate-chat-msg flex ${
                    msg.sender === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-2xl rounded-2xl px-4 py-3 text-sm transition-shadow duration-150 ${
                      msg.sender === 'user'
                        ? 'bg-[#1B3B35] text-white'
                        : 'border border-[#E2E8F0] bg-white text-slate-800 shadow-sm'
                    }`}
                  >
                    {/* Emergency Escalation Banner */}
                    {msg.escalated && (
                      <div className="animate-notice-in mb-3 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                        <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                        <div>
                          HIGH-RISK EMERGENCY ALERT: Your message requires
                          immediate medical attention. Please seek emergency
                          care right away or wait for an urgent callback from
                          clinic staff.
                        </div>
                      </div>
                    )}

                    {/* Dosage / Out-of-Scope Refusal Callout */}
                    {msg.refusal && (
                      <div className="animate-notice-in mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        <div>
                          Clinical Safety Refusal: MediFront AI cannot
                          prescribe, adjust medication dosages, or diagnose new
                          conditions.
                        </div>
                      </div>
                    )}

                    <p className="whitespace-pre-wrap leading-relaxed">
                      {msg.text}
                    </p>

                    {(msg.refusal || msg.noGroundedAnswer) && (
                      <div className="animate-notice-in mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E7DEC8] bg-[#FAF8F2] px-3 py-2 text-xs text-[#6B5016]">
                        <span>
                          {msg.noGroundedAnswer
                            ? 'Need help from our care team?'
                            : 'Need physician clarification on this request?'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowEscalateModal(true)}
                          className="btn-primary !px-2.5 !py-1 text-[11px]"
                        >
                          <PhoneCall className="h-3 w-3" />
                          Request Staff Callback
                        </button>
                      </div>
                    )}

                    {/* Minimal Expandable References (hidden pills by default) */}
                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-2.5 border-t border-slate-100 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCitations((prev) => ({
                              ...prev,
                              [msg.id]: !isSourcesOpen,
                            }))
                          }
                          className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition duration-150 hover:bg-slate-100 hover:text-slate-800"
                          aria-expanded={isSourcesOpen}
                        >
                          <FileText className="h-3 w-3" />
                          <span>
                            {isSourcesOpen
                              ? 'Hide references'
                              : `Clinical references (${msg.citations.length})`}
                          </span>
                          <ChevronDown
                            className={`h-3 w-3 transition-transform duration-150 ease-out ${
                              isSourcesOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        <div
                          className={`collapsible-grid ${
                            isSourcesOpen ? 'is-open mt-2' : ''
                          }`}
                        >
                          <div className="collapsible-inner">
                            <div className="rounded-xl border border-[#E2E8F0] bg-[#F4F7F6]/70 px-3 py-2 text-[11px] text-slate-600 space-y-1">
                              {msg.citations.map((cit, idx) => {
                                const label =
                                  typeof cit === 'string'
                                    ? cit
                                    : cit.title ||
                                      cit.category ||
                                      `Guideline #${cit.doc_id ?? idx + 1}`
                                const scoreText =
                                  typeof cit !== 'string' && cit.score !== undefined
                                    ? ` (Match score: ${cit.score.toFixed(2)})`
                                    : ''
                                return (
                                  <div key={idx} className="flex items-center gap-1.5">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                                    <span className="font-medium text-slate-700">
                                      {label}
                                      {scoreText}
                                    </span>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {msg.disclaimer && (
                      <p className="mt-2 text-[11px] italic text-slate-400">
                        {msg.disclaimer}
                      </p>
                    )}

                    <div
                      className={`mt-1.5 text-[10px] ${
                        msg.sender === 'user'
                          ? 'text-emerald-100/70'
                          : 'text-slate-400'
                      }`}
                    >
                      {msg.timestamp}
                    </div>
                  </div>
                </div>
                )
              })}
              {chatSending && (
                <div className="animate-chat-msg flex justify-start">
                  <div className="inline-flex items-center gap-2.5 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs text-slate-600 shadow-sm">
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      <span className="typing-dot" />
                      <span className="typing-dot typing-dot-2" />
                      <span className="typing-dot typing-dot-3" />
                    </span>
                    <span>Reviewing your care records...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input */}
            <form
              onSubmit={handleSendChat}
              className="flex items-center gap-3 border-t border-[#E2E8F0] bg-white p-4"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask about post-care recovery, wound care, diet, or warning signs..."
                className="clinical-input flex-1"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim()}
                className="btn-primary shrink-0"
              >
                <Send className="h-4 w-4" />
                Ask Guide
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 5: MY PROFILE (PERSONAL DETAILS, BLOOD GROUP, ALLERGIES & PASSWORD) */}
      {activeTab === 'profile' && (
        <MyProfilePanel
          user={profileUser}
          mrn={ehr?.mrn || profileUser.mrn}
          onProfileUpdated={(updated) => {
            setProfileUser(updated)
            setEhr((prev) =>
              prev
                ? {
                    ...prev,
                    full_name: updated.full_name,
                    gender: updated.gender ?? prev.gender,
                    blood_group: updated.blood_group ?? prev.blood_group,
                    allergies: updated.allergies ?? prev.allergies,
                  }
                : prev
            )
            void loadEhr()
          }}
        />
      )}

      {/* Request Staff Callback Modal */}
      {showEscalateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="clinical-card animate-notice-in w-full max-w-md p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <PhoneCall className="h-4 w-4" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Request Staff Callback
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEscalateModal(false)}
                className="text-xs font-semibold text-slate-400 hover:text-slate-600"
              >
                Close
              </button>
            </div>

            <p className="mt-2 text-xs text-slate-500">
              Describe your symptom or concern. Our clinical staff will review
              your request and follow up promptly.
            </p>

            {escalateFeedback && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {escalateFeedback}
              </div>
            )}

            <form onSubmit={handleEscalateSubmit} className="mt-4 space-y-4">
              <textarea
                rows={4}
                required
                value={escalateReason}
                onChange={(e) => setEscalateReason(e.target.value)}
                placeholder="e.g., Persistent fever above 38.5°C after discharge..."
                className="clinical-input"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEscalateModal(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={escalating}
                  className="btn-primary"
                >
                  {escalating ? 'Submitting...' : 'Submit Callback Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  )
}
