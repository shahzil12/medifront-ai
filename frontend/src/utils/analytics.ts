import type {
  AuditLogEntry,
  EscalationItem,
  RagKnowledgeDoc,
} from '../types'

export type RangeDays = 7 | 14 | 30

const ACTION_LABELS: Record<string, string> = {
  USER_LOGIN: 'Signed in',
  USER_REGISTER: 'Registered patient account',
  REGISTER: 'Registered patient account',
  PASSWORD_CHANGED: 'Changed password',
  CHANGE_PASSWORD: 'Changed password',
  PROFILE_UPDATED: 'Updated profile details',
  UPDATE_PROFILE: 'Updated profile details',
  VERIFY_DOCTOR: 'Updated physician verification',
  DOCTOR_VERIFIED: 'Verified physician license',
  DOCTOR_CREATED: 'Added physician',
  CREATE_DOCTOR: 'Added physician',
  STAFF_CREATED: 'Added medical staff',
  CREATE_STAFF: 'Added medical staff',
  USER_TOGGLED: 'Toggled account status',
  TOGGLE_USER_ACTIVE: 'Toggled account status',
  SETTINGS_UPDATED: 'Updated clinic settings',
  UPDATE_SETTINGS: 'Updated clinic settings',
  KNOWLEDGE_CREATED: 'Added knowledge document',
  KNOWLEDGE_UPLOADED: 'Uploaded knowledge document',
  CREATE_KNOWLEDGE: 'Added knowledge document',
  KNOWLEDGE_UPDATED: 'Updated knowledge document',
  UPDATE_KNOWLEDGE: 'Updated knowledge document',
  KNOWLEDGE_DELETED: 'Archived knowledge document',
  DELETE_KNOWLEDGE: 'Archived knowledge document',
  KNOWLEDGE_RETRIED: 'Retried document indexing',
  KNOWLEDGE_APPROVED: 'Approved care guideline',
  APPROVE_GUIDELINE: 'Approved care guideline',
  ESCALATION_CREATED: 'Logged callback escalation',
  ESCALATION_RESOLVED: 'Resolved callback request',
  RESOLVE_ESCALATION: 'Resolved callback request',
  APPOINTMENT_BOOKED: 'Booked appointment',
  BOOK_APPOINTMENT: 'Booked appointment',
  APPOINTMENT_CANCELLED: 'Cancelled appointment',
  CANCEL_APPOINTMENT: 'Cancelled appointment',
  APPOINTMENT_UPDATED: 'Updated appointment status',
  EHR_CREATED: 'Recorded verified EHR',
  CREATE_EHR: 'Recorded verified EHR',
  VITALS_RECORDED: 'Recorded patient vitals',
  RECORD_VITALS: 'Recorded patient vitals',
  RAG_CHAT: 'Post-care AI query',
}

export function humanizeAction(action?: string | null, resource?: string | null): string {
  const raw = (action || '').trim()
  if (!raw) return 'Recorded activity'
  const upper = raw.toUpperCase()
  if (ACTION_LABELS[upper]) {
    return ACTION_LABELS[upper]
  }
  const clean = raw
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  const sentence = clean.charAt(0).toUpperCase() + clean.slice(1)
  if (resource && !sentence.toLowerCase().includes(resource.toLowerCase())) {
    return `${sentence} (${resource.toLowerCase()})`
  }
  return sentence
}

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const diffMs = Date.now() - date.getTime()
  const diffSec = Math.round(diffMs / 1000)
  if (diffSec < 60) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDays = Math.floor(diffHr / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

export function formatMinutesLabel(minutes: number | null): string {
  if (minutes === null || Number.isNaN(minutes)) return '—'
  if (minutes < 1) return '< 1m'
  const rounded = Math.round(minutes)
  if (rounded < 60) return `${rounded}m`
  const hrs = Math.floor(rounded / 60)
  const mins = rounded % 60
  if (hrs < 24) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`
  const days = Math.floor(hrs / 24)
  const remHrs = hrs % 24
  return remHrs > 0 ? `${days}d ${remHrs}h` : `${days}d`
}

export function computeResolutionMinutes(
  createdAt?: string | null,
  resolvedAt?: string | null
): number | null {
  if (!createdAt || !resolvedAt) return null
  const start = new Date(createdAt).getTime()
  const end = new Date(resolvedAt).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return (end - start) / 60000
}

function toLocalDayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function buildDaySkeleton(rangeDays: RangeDays): Array<{ key: string; label: string }> {
  const result: Array<{ key: string; label: string }> = []
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  for (let i = rangeDays - 1; i >= 0; i -= 1) {
    const dt = new Date(today)
    dt.setDate(today.getDate() - i)
    result.push({
      key: toLocalDayKey(dt),
      label: dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    })
  }
  return result
}

export interface CallbackDayPoint {
  key: string
  label: string
  opened: number
  resolved: number
}

export function buildCallbacksTimeSeries(
  escalations: EscalationItem[],
  rangeDays: RangeDays
): {
  buckets: CallbackDayPoint[]
  totalOpened: number
  totalResolved: number
  takeaway: string
} {
  const days = buildDaySkeleton(rangeDays)
  const map = new Map<string, CallbackDayPoint>(
    days.map((d) => [d.key, { ...d, opened: 0, resolved: 0 }])
  )

  for (const esc of escalations) {
    if (esc.created_at) {
      const dt = new Date(esc.created_at)
      if (!Number.isNaN(dt.getTime())) {
        const bucket = map.get(toLocalDayKey(dt))
        if (bucket) bucket.opened += 1
      }
    }
    if (esc.resolved_at) {
      const dt = new Date(esc.resolved_at)
      if (!Number.isNaN(dt.getTime())) {
        const bucket = map.get(toLocalDayKey(dt))
        if (bucket) bucket.resolved += 1
      }
    }
  }

  const buckets = Array.from(map.values())
  const totalOpened = buckets.reduce((acc, b) => acc + b.opened, 0)
  const totalResolved = buckets.reduce((acc, b) => acc + b.resolved, 0)
  const takeaway =
    totalOpened === 0 && totalResolved === 0
      ? `No callback requests recorded over the last ${rangeDays} days.`
      : `${totalOpened} opened and ${totalResolved} resolved in the last ${rangeDays} days.`

  return { buckets, totalOpened, totalResolved, takeaway }
}

export interface ActivityDayPoint {
  key: string
  label: string
  count: number
}

export function buildActivityTimeSeries(
  auditLogs: AuditLogEntry[],
  rangeDays: RangeDays
): {
  buckets: ActivityDayPoint[]
  totalEvents: number
  takeaway: string
} {
  const days = buildDaySkeleton(rangeDays)
  const map = new Map<string, ActivityDayPoint>(
    days.map((d) => [d.key, { ...d, count: 0 }])
  )

  for (const log of auditLogs) {
    if (!log.timestamp) continue
    const dt = new Date(log.timestamp)
    if (Number.isNaN(dt.getTime())) continue
    const bucket = map.get(toLocalDayKey(dt))
    if (bucket) bucket.count += 1
  }

  const buckets = Array.from(map.values())
  const totalEvents = buckets.reduce((acc, b) => acc + b.count, 0)
  const peak = buckets.reduce(
    (best, cur) => (cur.count > best.count ? cur : best),
    buckets[0] ?? { label: '', count: 0 }
  )

  const takeaway =
    totalEvents === 0
      ? `No logged events over the last ${rangeDays} days.`
      : `${totalEvents} total events · peak ${peak.count} on ${peak.label}.`

  return { buckets, totalEvents, takeaway }
}

export interface KnowledgeHealthSummary {
  totalDocs: number
  totalChunks: number
  indexed: number
  processing: number
  problem: number
  archived: number
}

export function buildKnowledgeHealth(
  docs: RagKnowledgeDoc[],
  fallbackChunks?: number
): KnowledgeHealthSummary {
  let indexed = 0
  let processing = 0
  let problem = 0
  let archived = 0
  let chunkSum = 0

  for (const doc of docs) {
    const status = (doc.status || 'Indexed').toLowerCase()
    chunkSum += doc.chunk_count ?? 0
    if (status === 'indexed') {
      indexed += 1
    } else if (status === 'failed' || status === 'rejected') {
      problem += 1
    } else if (status === 'archived') {
      archived += 1
    } else {
      processing += 1
    }
  }

  return {
    totalDocs: docs.length,
    totalChunks: chunkSum || fallbackChunks || 0,
    indexed,
    processing,
    problem,
    archived,
  }
}

export interface RiskBucket {
  label: 'High' | 'Medium' | 'Low'
  count: number
  tone: 'brick' | 'amber' | 'slate'
}

export function buildRiskBreakdown(escalations: EscalationItem[]): {
  buckets: RiskBucket[]
  total: number
} {
  let high = 0
  let medium = 0
  let low = 0

  for (const esc of escalations) {
    const r = (esc.risk_level || '').toLowerCase()
    if (r === 'high') high += 1
    else if (r === 'low') low += 1
    else medium += 1
  }

  return {
    buckets: [
      { label: 'High', count: high, tone: 'brick' },
      { label: 'Medium', count: medium, tone: 'amber' },
      { label: 'Low', count: low, tone: 'slate' },
    ],
    total: escalations.length,
  }
}

export interface ResolvedSamplePoint {
  id: number
  patient: string
  minutes: number
  label: string
}

export interface ResolutionStatsSummary {
  resolvedCount: number
  medianMinutes: number | null
  slowestMinutes: number | null
  recentPoints: ResolvedSamplePoint[]
}

export function buildResolutionStats(
  escalations: EscalationItem[]
): ResolutionStatsSummary {
  const samples: Array<{
    id: number
    patient: string
    minutes: number
    resolvedMs: number
  }> = []

  for (const esc of escalations) {
    if (esc.status.toLowerCase() !== 'resolved') continue
    const mins = computeResolutionMinutes(esc.created_at, esc.resolved_at)
    if (mins === null) continue
    samples.push({
      id: esc.id,
      patient: esc.patient_name || `Request #${esc.id}`,
      minutes: mins,
      resolvedMs: new Date(esc.resolved_at!).getTime(),
    })
  }

  if (samples.length === 0) {
    return {
      resolvedCount: 0,
      medianMinutes: null,
      slowestMinutes: null,
      recentPoints: [],
    }
  }

  const sortedMinutes = [...samples].map((s) => s.minutes).sort((a, b) => a - b)
  const mid = Math.floor(sortedMinutes.length / 2)
  const medianMinutes =
    sortedMinutes.length % 2 === 1
      ? sortedMinutes[mid]
      : (sortedMinutes[mid - 1] + sortedMinutes[mid]) / 2
  const slowestMinutes = sortedMinutes[sortedMinutes.length - 1]

  const recentTen = [...samples]
    .sort((a, b) => a.resolvedMs - b.resolvedMs)
    .slice(-10)
    .map((s) => ({
      id: s.id,
      patient: s.patient,
      minutes: s.minutes,
      label: formatMinutesLabel(s.minutes),
    }))

  return {
    resolvedCount: samples.length,
    medianMinutes,
    slowestMinutes,
    recentPoints: recentTen,
  }
}
