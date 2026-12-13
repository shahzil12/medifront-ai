import axios, { AxiosError } from 'axios'
import type {
  AdminDoctorItem,
  AdminOverview,
  AdminStaffItem,
  Appointment,
  AuditLogEntry,
  BookAppointmentPayload,
  ChangePasswordPayload,
  ClinicSettings,
  CreateDoctorPayload,
  CreateEHRPayload,
  CreateStaffPayload,
  CreateVitalsPayload,
  CreateWorkingHoursPayload,
  DoctorEditAppointmentPayload,
  DoctorResolvePayload,
  DoctorSummary,
  DoctorTodayDashboard,
  EHRRecord,
  EscalationItem,
  LoginResponse,
  PersistedChatSession,
  QueueAppointment,
  RagChatResponse,
  RagKnowledgeDoc,
  RagRetrieveResponse,
  RegisterPayload,
  RegisterResponse,
  SpecialtyItem,
  StaffOverviewResponse,
  TimeSlot,
  UpdateProfilePayload,
  UpdateWorkingHourPayload,
  User,
  VitalsRecord,
  WorkingHourRule,
} from '../types'

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? '/api/v1' : 'http://127.0.0.1:8000/api/v1')

export function getAlertsWebSocketUrl(token: string): string {
  const wsBase = API_BASE_URL.replace(/^http/i, 'ws')
  return `${wsBase}/rag/ws/alerts?token=${encodeURIComponent(token)}`
}

export const TOKEN_STORAGE_KEY = 'medifront_token'
export const USER_STORAGE_KEY = 'medifront_user'

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
})

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const requestUrl = error.config?.url || ''
    const isAuthRequest =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register')
    if (error.response?.status === 401 && !isAuthRequest) {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
      localStorage.removeItem(USER_STORAGE_KEY)
      window.dispatchEvent(new CustomEvent('medifront:unauthorized'))
    }
    return Promise.reject(error)
  }
)

export function extractErrorMessage(
  err: unknown,
  fallback = 'An unexpected error occurred.'
): string {
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<{ detail?: unknown; message?: string }>
    const detail = axiosErr.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail.length > 0) {
      return detail
        .map((item) =>
          typeof item === 'object' && item !== null && 'msg' in item
            ? String((item as { msg: unknown }).msg)
            : JSON.stringify(item)
        )
        .join(', ')
    }
    if (axiosErr.response?.data?.message) return axiosErr.response.data.message
    if (axiosErr.code === 'ERR_NETWORK') {
      return `Cannot reach backend at ${API_BASE_URL}. Ensure the FastAPI server is running.`
    }
    return axiosErr.message || fallback
  }
  if (err instanceof Error) return err.message
  return fallback
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as User
  } catch {
    return null
  }
}

export function saveAuthSession(token: string, user: User): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token)
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user))
}

export function clearAuthSession(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY)
  localStorage.removeItem(USER_STORAGE_KEY)
}

// ── Auth ────────────────────────────────────────────────────────────────────
export const authApi = {
  async login(email: string, password: string): Promise<LoginResponse> {
    const { data } = await apiClient.post<LoginResponse>('/auth/login', {
      email,
      password,
    })
    return data
  },
  async register(payload: RegisterPayload): Promise<RegisterResponse> {
    const { data } = await apiClient.post<RegisterResponse>(
      '/auth/register',
      payload
    )
    return data
  },
  async getMe(): Promise<User> {
    const { data } = await apiClient.get<User>('/auth/me')
    return data
  },
  async getProfile(): Promise<User> {
    const { data } = await apiClient.get<User>('/auth/profile')
    return data
  },
  async updateProfile(payload: UpdateProfilePayload): Promise<User> {
    const { data } = await apiClient.patch<User>('/auth/profile', payload)
    return data
  },
  async changePassword(payload: ChangePasswordPayload): Promise<{ message: string }> {
    const { data } = await apiClient.post<{ message: string }>(
      '/auth/change-password',
      payload
    )
    return data
  },
  async uploadAvatar(file: File): Promise<User> {
    const formData = new FormData()
    formData.append('file', file)
    const { data } = await apiClient.post<User>('/auth/profile/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data
  },
}

// ── Scheduling ──────────────────────────────────────────────────────────────
export const schedulingApi = {
  async getDoctors(): Promise<DoctorSummary[]> {
    const { data } = await apiClient.get<
      DoctorSummary[] | { doctors: DoctorSummary[] }
    >('/scheduling/doctors')
    return Array.isArray(data) ? data : data.doctors ?? []
  },
  async getSlots(doctorId: number, date: string): Promise<TimeSlot[]> {
    const { data } = await apiClient.get<
      TimeSlot[] | { slots: TimeSlot[] }
    >('/scheduling/slots', {
      params: { doctor_id: doctorId, date },
    })
    return Array.isArray(data) ? data : data.slots ?? []
  },
  async bookAppointment(
    payload: BookAppointmentPayload
  ): Promise<Appointment> {
    const { data } = await apiClient.post<Appointment>(
      '/scheduling/book',
      payload
    )
    return data
  },
  async getMyAppointments(): Promise<Appointment[]> {
    const { data } = await apiClient.get<
      Appointment[] | { appointments: Appointment[] }
    >('/scheduling/my-appointments')
    return Array.isArray(data) ? data : data.appointments ?? []
  },
  async cancelAppointment(appointmentId: number): Promise<void> {
    await apiClient.patch(`/scheduling/${appointmentId}/cancel`)
  },
  async doctorResolve(
    appointmentId: number,
    payload: DoctorResolvePayload
  ): Promise<void> {
    await apiClient.patch(
      `/scheduling/${appointmentId}/doctor-resolve`,
      payload
    )
  },
  async getDoctorUpcoming(days = 14): Promise<QueueAppointment[]> {
    const { data } = await apiClient.get<QueueAppointment[]>(
      '/scheduling/doctor/upcoming',
      { params: { days } }
    )
    return Array.isArray(data) ? data : []
  },
  async doctorEditAppointment(
    appointmentId: number,
    payload: DoctorEditAppointmentPayload
  ): Promise<QueueAppointment> {
    const { data } = await apiClient.patch<QueueAppointment>(
      `/scheduling/${appointmentId}/doctor-edit`,
      payload
    )
    return data
  },
  async getDoctorWorkingHours(): Promise<WorkingHourRule[]> {
    const { data } = await apiClient.get<WorkingHourRule[]>(
      '/scheduling/doctor/working-hours'
    )
    return Array.isArray(data) ? data : []
  },
  async addDoctorWorkingHours(
    payload: CreateWorkingHoursPayload
  ): Promise<WorkingHourRule[]> {
    const { data } = await apiClient.post<WorkingHourRule[]>(
      '/scheduling/doctor/working-hours',
      payload
    )
    return Array.isArray(data) ? data : []
  },
  async updateDoctorWorkingHour(
    whId: number,
    payload: UpdateWorkingHourPayload
  ): Promise<WorkingHourRule> {
    const { data } = await apiClient.patch<WorkingHourRule>(
      `/scheduling/doctor/working-hours/${whId}`,
      payload
    )
    return data
  },
  async deleteDoctorWorkingHour(whId: number): Promise<void> {
    await apiClient.delete(`/scheduling/doctor/working-hours/${whId}`)
  },
}

// ── Clinical / EHR ──────────────────────────────────────────────────────────
export const clinicalApi = {
  async getEhr(patientId: number): Promise<EHRRecord> {
    const { data } = await apiClient.get<EHRRecord>(
      `/clinical/ehr/${patientId}`
    )
    return data
  },
  async createEhr(payload: CreateEHRPayload): Promise<unknown> {
    const { data } = await apiClient.post('/clinical/ehr', payload)
    return data
  },
  async getDoctorToday(): Promise<DoctorTodayDashboard> {
    const { data } = await apiClient.get<DoctorTodayDashboard>(
      '/clinical/doctor/today'
    )
    return data
  },
  async updateAppointmentStatus(
    appointmentId: number,
    status: string
  ): Promise<void> {
    await apiClient.patch(`/clinical/appointments/${appointmentId}/status`, {
      status,
    })
  },
  async completeConsultation(
    appointmentId: number,
    completed = true
  ): Promise<{ appointment_id: number; status: string; consultation_completed: boolean }> {
    const { data } = await apiClient.patch<{
      appointment_id: number
      status: string
      consultation_completed: boolean
    }>(`/clinical/appointments/${appointmentId}/complete`, { completed })
    return data
  },
  async getStaffOverview(): Promise<StaffOverviewResponse> {
    const { data } = await apiClient.get<StaffOverviewResponse>(
      '/clinical/staff/overview'
    )
    return data
  },
  async recordVitals(payload: CreateVitalsPayload): Promise<VitalsRecord> {
    const { data } = await apiClient.post<VitalsRecord>(
      '/clinical/vitals',
      payload
    )
    return data
  },
}

// ── RAG Post-Care AI & Knowledge Base ───────────────────────────────────────
export const ragApi = {
  async chat(message: string, sessionId?: number): Promise<RagChatResponse> {
    const { data } = await apiClient.post<RagChatResponse>(
      '/rag/chat',
      {
        message,
        session_id: sessionId,
      },
      { timeout: 120000 }
    )
    return data
  },
  async getChatHistory(): Promise<PersistedChatSession[]> {
    const { data } = await apiClient.get<PersistedChatSession[]>('/rag/chat/history')
    return Array.isArray(data) ? data : []
  },
  async startNewChatSession(): Promise<{ session_id: number; started_at: string }> {
    const { data } = await apiClient.post<{ session_id: number; started_at: string }>(
      '/rag/chat/sessions/new'
    )
    return data
  },
  async escalate(reason: string, sessionId?: number): Promise<unknown> {
    const { data } = await apiClient.post('/rag/escalate', {
      reason,
      session_id: sessionId,
    })
    return data
  },
  async getSpecialties(): Promise<SpecialtyItem[]> {
    const { data } = await apiClient.get<SpecialtyItem[]>('/rag/specialties')
    return Array.isArray(data) ? data : []
  },
  async getKnowledge(): Promise<RagKnowledgeDoc[]> {
    const { data } = await apiClient.get<
      RagKnowledgeDoc[] | { documents?: RagKnowledgeDoc[]; items?: RagKnowledgeDoc[] }
    >('/rag/knowledge')
    if (Array.isArray(data)) return data
    return data.documents ?? data.items ?? []
  },
  async createKnowledge(payload: {
    title: string
    category: string
    content: string
    specialty_id?: number | null
  }): Promise<RagKnowledgeDoc> {
    const { data } = await apiClient.post<RagKnowledgeDoc>(
      '/rag/knowledge',
      payload
    )
    return data
  },
  async uploadKnowledge(formData: FormData): Promise<RagKnowledgeDoc> {
    const { data } = await apiClient.post<RagKnowledgeDoc>(
      '/rag/knowledge/upload',
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      }
    )
    return data
  },
  async updateKnowledge(
    docId: number,
    payload: {
      title?: string
      category?: string
      content?: string
      specialty_id?: number | null
    }
  ): Promise<RagKnowledgeDoc> {
    const { data } = await apiClient.put<RagKnowledgeDoc>(
      `/rag/knowledge/${docId}`,
      payload
    )
    return data
  },
  async deleteKnowledge(docId: number): Promise<void> {
    await apiClient.delete(`/rag/knowledge/${docId}`)
  },
  async retryKnowledge(docId: number): Promise<RagKnowledgeDoc> {
    const { data } = await apiClient.post<RagKnowledgeDoc>(
      `/rag/knowledge/${docId}/retry`
    )
    return data
  },
  async approveKnowledge(docId: number): Promise<void> {
    await apiClient.patch(`/rag/knowledge/${docId}/approve`)
  },
  async retrieveTest(payload: {
    query: string
    scope: 'clinic_general_voice' | 'patient_post_care'
    specialty_id?: number | null
    top_k?: number
    include_below_threshold?: boolean
  }): Promise<RagRetrieveResponse> {
    const { data } = await apiClient.post<RagRetrieveResponse>(
      '/rag/retrieve',
      payload
    )
    return data
  },
}

// ── Admin Governance ────────────────────────────────────────────────────────
export const adminApi = {
  async getOverview(): Promise<AdminOverview> {
    const { data } = await apiClient.get<
      AdminOverview | { metrics: AdminOverview }
    >('/admin/overview')
    return 'metrics' in data ? data.metrics : data
  },
  async getDoctors(): Promise<AdminDoctorItem[]> {
    const { data } = await apiClient.get<
      AdminDoctorItem[] | { doctors: AdminDoctorItem[] }
    >('/admin/doctors')
    return Array.isArray(data) ? data : data.doctors ?? []
  },
  async verifyDoctor(doctorId: number): Promise<void> {
    await apiClient.patch(`/admin/doctors/${doctorId}/verify`)
  },
  async createDoctor(payload: CreateDoctorPayload): Promise<AdminDoctorItem> {
    const { data } = await apiClient.post<AdminDoctorItem>(
      '/admin/doctors',
      payload
    )
    return data
  },
  async getStaff(): Promise<AdminStaffItem[]> {
    const { data } = await apiClient.get<AdminStaffItem[]>('/admin/staff')
    return Array.isArray(data) ? data : []
  },
  async createStaff(payload: CreateStaffPayload): Promise<AdminStaffItem> {
    const { data } = await apiClient.post<AdminStaffItem>(
      '/admin/staff',
      payload
    )
    return data
  },
  async toggleUserActive(userId: number): Promise<void> {
    await apiClient.patch(`/admin/users/${userId}/toggle-active`)
  },
  async getSettings(): Promise<ClinicSettings> {
    const { data } = await apiClient.get<ClinicSettings>('/admin/settings')
    return data
  },
  async updateSettings(settings: ClinicSettings): Promise<ClinicSettings> {
    const { data } = await apiClient.put<
      ClinicSettings | { settings: ClinicSettings }
    >('/admin/settings', settings)
    return 'settings' in data ? data.settings : data
  },
  async getEscalations(): Promise<EscalationItem[]> {
    const { data } = await apiClient.get<
      EscalationItem[] | { escalations: EscalationItem[] }
    >('/admin/escalations')
    return Array.isArray(data) ? data : data.escalations ?? []
  },
  async resolveEscalation(
    escalationId: number,
    resolutionNote: string
  ): Promise<void> {
    await apiClient.patch(`/admin/escalations/${escalationId}/resolve`, {
      resolution_note: resolutionNote,
    })
  },
  async getAuditLogs(): Promise<AuditLogEntry[]> {
    const { data } = await apiClient.get<
      AuditLogEntry[] | { logs?: AuditLogEntry[]; audit_logs?: AuditLogEntry[] }
    >('/admin/audit-logs')
    if (Array.isArray(data)) return data
    return data.logs ?? data.audit_logs ?? []
  },
}
