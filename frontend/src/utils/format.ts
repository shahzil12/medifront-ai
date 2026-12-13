export function formatDateTime(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatSlotTime(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function getTodayIsoDate(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function truncateHash(hash?: string | null, length = 16): string {
  if (!hash) return '—'
  if (hash.length <= length) return hash
  return `${hash.slice(0, length)}…`
}

const BACKEND_ORIGIN = (
  import.meta.env.VITE_API_BASE_URL || (import.meta.env.PROD ? '/api/v1' : 'http://127.0.0.1:8000/api/v1')
).replace(/\/api\/v1\/?$/, '')

const MALE_NAME_HINTS = new Set([
  'ahmed', 'ahmad', 'ali', 'usman', 'omar', 'umar', 'bilal', 'hamza',
  'zain', 'hassan', 'husnain', 'saad', 'salman', 'tariq', 'imran',
  'kamran', 'faisal', 'waqas', 'rizwan', 'adnan', 'arslan', 'fahad',
  'danish', 'rayan', 'zayd', 'asif', 'khalid', 'farhan', 'naveed',
  'john', 'david', 'michael', 'daniel', 'james', 'robert', 'mark',
])

export interface DoctorPhotoOptions {
  avatarUrl?: string | null
  gender?: string | null
  fullName?: string | null
}

export function getFallbackDoctorPhoto(
  doctorId?: number | null,
  options?: Pick<DoctorPhotoOptions, 'gender' | 'fullName'>
): string {
  const g = (options?.gender || '').trim().toLowerCase()
  if (g === 'male') {
    return '/images/doctor-2.jpg'
  }
  if (g === 'female') {
    const femaleIdx = (Math.max(1, doctorId ?? 1) % 2) === 0 ? 3 : 1
    return `/images/doctor-${femaleIdx}.jpg`
  }

  const nameTokens = (options?.fullName || '')
    .toLowerCase()
    .replace(/\bdr\.?\b/g, ' ')
    .split(/[^a-z]+/)
    .filter(Boolean)
  if (nameTokens.some((tok) => MALE_NAME_HINTS.has(tok))) {
    return '/images/doctor-2.jpg'
  }

  const idx = ((Math.max(1, doctorId ?? 1) - 1) % 3) + 1
  return `/images/doctor-${idx}.jpg`
}

export function getDoctorPhoto(
  doctorId?: number | null,
  options?: DoctorPhotoOptions
): string {
  const custom = (options?.avatarUrl || '').trim()
  if (custom) {
    if (custom.startsWith('/uploads/')) {
      return `${BACKEND_ORIGIN}${custom}`
    }
    return custom
  }

  return getFallbackDoctorPhoto(doctorId, options)
}

export function handleDoctorPhotoError(
  event: { currentTarget: HTMLImageElement },
  doctorId?: number | null,
  options?: Pick<DoctorPhotoOptions, 'gender' | 'fullName'>
): void {
  const img = event.currentTarget
  if (img.dataset.fallbackApplied === '1') return
  img.dataset.fallbackApplied = '1'
  img.src = getFallbackDoctorPhoto(doctorId, options)
}
