export type UserRole = 'patient' | 'doctor' | 'admin'

export interface User {
  id: number
  full_name: string
  email: string
  role: UserRole
  mrn?: string
  patient_id?: number
  doctor_id?: number
  is_active?: boolean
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
  doctor_specialty?: string
  slot_start: string
  slot_end?: string
  reason?: string
  status: string
  channel?: string
  notice_message?: string | null
  is_late_standby?: boolean
  created_at?: string
}

export interface VitalsRecord {
  id?: number
  recorded_at?: string
  created_at?: string
  bp_sys?: number | string
  bp_dia?: number | string
  heart_rate?: number | string
  temp?: number | string
  spo2?: number | string
  doctor_name?: string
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
  bp_sys: number
  bp_dia: number
  heart_rate: number
  temp: number
  spo2: number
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
  disclaimer?: string
  escalated: boolean
  refusal: boolean
}

export interface RagKnowledgeDoc {
  id?: number
  doc_id?: number
  title: string
  category: string
  content: string
  is_approved: boolean
  created_at?: string
  approved_by?: string | null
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
  is_late_standby?: boolean
  channel?: string
}

export interface DoctorTodayDashboard {
  total_today: number
  checked_in: number
  in_consultation: number
  completed: number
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
  open_escalations: number
}

export interface AdminDoctorItem {
  doctor_id: number
  user_id: number
  full_name: string
  email: string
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
