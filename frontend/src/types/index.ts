export type UserRole = 'patient' | 'doctor' | 'staff' | 'admin'

export interface User {
  id: number
  full_name: string
  email: string
  role: UserRole
  phone?: string | null
  gender?: string | null
  avatar_url?: string | null
  mrn?: string
  patient_id?: number
  blood_group?: string | null
  allergies?: string | null
  doctor_id?: number
  specialty?: string | null
  pmc_license?: string | null
  is_active?: boolean
}

export interface UpdateProfilePayload {
  full_name?: string
  phone?: string
  gender?: string
  avatar_url?: string
  blood_group?: string
  allergies?: string
  specialty?: string
  pmc_license?: string
}

export interface ChangePasswordPayload {
  current_password: string
  new_password: string
}

export interface CreateStaffPayload {
  full_name: string
  email: string
  password: string
  phone?: string
  gender?: string
}

export interface AdminStaffItem {
  user_id: number
  full_name: string
  email: string
  phone?: string | null
  gender?: string | null
  avatar_url?: string | null
  is_active: boolean
}

export interface CreateDoctorPayload {
  full_name: string
  email: string
  password: string
  specialty: string
  pmc_license: string
  phone?: string
  gender?: string
  is_verified?: boolean
}

export interface LoginResponse {
  access_token: string
  token_type: string
  user: User
}

export interface RegisterPayload {
  full_name: string
  email: string
  password: string
  phone?: string
  gender?: string
  blood_group?: string
  allergies?: string
}

export interface RegisterResponse {
  access_token?: string
  token_type?: string
  user?: User
  id?: number
  mrn?: string
  full_name?: string
  email?: string
  role?: UserRole
  message?: string
}

export interface DoctorSummary {
  doctor_id: number
  id?: number
  full_name: string
  gender?: string | null
  avatar_url?: string | null
  specialty: string
  pmc_license: string
  is_verified?: boolean
}

export interface TimeSlot {
  slot_start: string
  slot_end?: string
  label?: string
  is_available: boolean
  reason?: string
}

export interface WorkingHourRule {
  id: number
  doctor_id: number
  weekday: number
  start_time: string
  end_time: string
  slot_minutes: number
}

export interface CreateWorkingHoursPayload {
  weekday?: number
  weekdays?: number[]
  start_time: string
  end_time: string
  slot_minutes: number
}

export interface UpdateWorkingHourPayload {
  weekday?: number
  start_time?: string
  end_time?: string
  slot_minutes?: number
}

export interface BookAppointmentPayload {
  doctor_id: number
  slot_start: string
  reason: string
  channel: 'Web'
}

export interface Appointment {
  id?: number
  appointment_id: number
  patient_id?: number
  patient_name?: string
  doctor_id?: number
  doctor_name?: string
  doctor_gender?: string | null
  doctor_avatar_url?: string | null
  doctor_specialty?: string
  slot_start: string
  slot_end?: string
  reason?: string
  status: string
  consultation_completed?: boolean
  channel?: string
  notice_message?: string | null
  is_late_standby?: boolean
  created_at?: string
}

export interface VitalsRecord {
  id?: number | string
  recorded_at?: string
  created_at?: string
  bp?: string | null
  bp_sys?: number | string
  bp_dia?: number | string
  heart_rate?: number | string
  temp?: number | string
  spo2?: number | string
  weight?: number | string | null
  height?: number | string | null
  notes?: string | null
  recorded_by_name?: string | null
  doctor_name?: string
}

export interface CreateVitalsPayload {
  patient_id: number
  appointment_id?: number
  bp_sys: number
  bp_dia: number
  heart_rate: number
  temp: number
  spo2: number
  weight?: number
  height?: number
  notes?: string
}

export interface StaffAppointmentItem {
  id: number
  appointment_id: number
  patient_id: number
  patient_name: string
  mrn?: string
  doctor_id: number
  doctor_name: string
  specialty?: string | null
  slot_start: string
  slot_end?: string
  reason?: string
  channel?: string
  status: string
  consultation_completed?: boolean
  latest_vitals?: VitalsRecord | null
}

export interface StaffPatientItem {
  patient_id: number
  mrn: string
  full_name: string
  phone?: string | null
  gender?: string | null
  blood_group?: string | null
  allergies?: string | null
  latest_vitals?: VitalsRecord | null
  vitals_history?: VitalsRecord[]
}

export interface StaffOverviewResponse {
  appointments: StaffAppointmentItem[]
  patients: StaffPatientItem[]
}

export interface DiagnosisRecord {
  id?: number
  icd_code: string
  diagnosis_description: string
  diagnosed_at?: string
  created_at?: string
  doctor_name?: string
}

export interface PrescriptionRecord {
  id?: number
  medication: string
  dosage: string
  frequency: string
  duration: string
  instructions?: string
  prescribed_at?: string
  created_at?: string
  doctor_name?: string
}

export interface EHRRecord {
  patient_id: number
  full_name?: string
  mrn?: string
  blood_group?: string | null
  allergies?: string | null
  phone?: string | null
  gender?: string | null
  vitals?: VitalsRecord[]
  latest_vitals?: VitalsRecord | null
  diagnoses?: DiagnosisRecord[]
  prescriptions?: PrescriptionRecord[]
  instructions?: string | null
  post_care_instructions?: string | null
  entries?: Array<{
    id?: number
    appointment_id?: number
    created_at?: string
    doctor_name?: string
    bp_sys?: number
    bp_dia?: number
    heart_rate?: number
    temp?: number
    spo2?: number
    icd_code?: string
    diagnosis_description?: string
    medication?: string
    dosage?: string
    frequency?: string
    duration?: string
    instructions?: string
  }>
}

export interface CreateEHRPayload {
  patient_id: number
  appointment_id?: number
  bp_sys?: number
  bp_dia?: number
  heart_rate?: number
  temp?: number
  spo2?: number
  icd_code: string
  diagnosis_description: string
  medication: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
}

export interface RagCitation {
  doc_id?: number | string
  title?: string
  category?: string
  score?: number
  snippet?: string
}

export interface RagChatResponse {
  reply: string
  citations: Array<RagCitation | string>
  source_chunk_ids?: number[]
  disclaimer?: string
  escalated: boolean
  risk_level?: string
  escalation_id?: number
  alert_dispatched?: boolean
  refusal: boolean
  refusal_reason?: string
  greeting?: boolean
  no_grounded_answer?: boolean
  grounded?: boolean
  grounding_failed?: boolean
  threshold?: number
  debug_info?: Record<string, unknown>
  session_id?: number | null
}

export interface PersistedChatMessage {
  message_id: number
  role: 'user' | 'assistant'
  content: string
  source_chunk_ids: number[]
  citations?: string[]
  grounded: boolean
  disclaimer?: string | null
  created_at: string
}

export interface PersistedChatSession {
  session_id: number
  started_at: string
  ended_at?: string | null
  messages: PersistedChatMessage[]
}

export interface SpecialtyItem {
  id: number
  name: string
  intake_protocol?: string | null
}

export type KnowledgeLifecycleStatus =
  | 'Uploaded'
  | 'Validating'
  | 'Parsing'
  | 'Embedding'
  | 'Indexed'
  | 'Rejected'
  | 'Failed'
  | 'Archived'

export interface RagKnowledgeDoc {
  id?: number
  doc_id?: number
  title: string
  category: string
  specialty_id?: number | null
  specialty_name?: string | null
  doctor_id?: number | null
  file_path?: string | null
  status?: KnowledgeLifecycleStatus | string
  error_message?: string | null
  chunk_count?: number
  content: string
  is_approved: boolean
  created_at?: string
  updated_at?: string
  approved_by?: string | null
  message?: string
}

export interface RetrievedChunkItem {
  chunk_id: number
  doc_id?: number | null
  instruction_id?: number | null
  patient_id?: number | null
  specialty_id?: number | null
  specialty_name?: string | null
  title: string
  category: string
  source_label: string
  chunk_index: number
  chunk_text: string
  score: number
  meets_threshold: boolean
}

export interface RagRetrieveResponse {
  query: string
  scope: string
  threshold: number
  no_grounded_answer: boolean
  chunks: RetrievedChunkItem[]
  excluded_chunks?: RetrievedChunkItem[]
}

export interface QueueAppointment {
  appointment_id: number
  id?: number
  patient_id: number
  patient_name: string
  mrn?: string
  slot_start: string
  slot_end?: string
  reason?: string
  status: string
  consultation_completed?: boolean
  latest_vitals?: VitalsRecord | null
  notice_message?: string | null
  is_late_standby?: boolean
  channel?: string
}

export interface DoctorEditAppointmentPayload {
  slot_start?: string
  reason?: string
  status?: string
  notice_message?: string
}

export interface DoctorTodayDashboard {
  total_today: number
  pending?: number
  confirmed?: number
  completed: number
  left?: number
  checked_in?: number
  in_consultation?: number
  estimated_delay_minutes: number
  queue?: QueueAppointment[]
  appointments?: QueueAppointment[]
}

export interface DoctorResolvePayload {
  action: 'cancel' | 'move'
  reason: string
  new_slot_start?: string
}

export interface EscalationItem {
  id: number
  patient_id?: number
  patient_name?: string
  mrn?: string
  trigger_type?: string
  risk_level?: string
  chat_session_id?: number | null
  reason: string
  status: string
  created_at?: string
  resolved_at?: string | null
  resolution_note?: string | null
}

export interface AdminOverview {
  total_patients: number
  total_doctors: number
  today_appointments: number
  indexed_knowledge_docs: number
  indexed_chunks?: number
  open_escalations: number
}

export interface AdminDoctorItem {
  doctor_id: number
  user_id: number
  full_name: string
  email: string
  gender?: string | null
  avatar_url?: string | null
  specialty: string
  pmc_license: string
  is_verified: boolean
  is_active: boolean
}

export interface ClinicSettings {
  clinic_name: string
  min_notice_minutes: number
  late_grace_minutes: number
  cosine_threshold: number
}

export interface AuditLogEntry {
  id?: number
  timestamp: string
  actor: string
  role: string
  action: string
  resource: string
  details?: string | Record<string, unknown>
  entry_hash: string
}
