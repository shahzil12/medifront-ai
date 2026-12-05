import React, { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileHeart,
  Lock,
  Mail,
  MessageSquareHeart,
  PhoneCall,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  User as UserIcon,
  UserPlus,
} from 'lucide-react'
import {
  authApi,
  extractErrorMessage,
  saveAuthSession,
  schedulingApi,
} from '../api/client'
import { Reveal } from '../components/Reveal'
import type { DoctorSummary, RegisterPayload, User } from '../types'

interface LoginPageProps {
  onAuthenticated: (user: User) => void
}

const ROLE_ANIMATION_CARDS = [
  {
    id: 'patient',
    role: 'Patient Portal',
    title: 'Web Scheduling & Grounded Post-Care',
    detail: 'Reserve verified slots, inspect read-only EHR vitals, and ask cited recovery questions.',
    badge: 'MRN Auto-Generated',
    icon: FileHeart,
  },
  {
    id: 'doctor',
    role: 'Doctor Workspace',
    title: 'Live Queue & Verified EHR Authoring',
    detail: 'Track Checked-In patients, resolve conflicts, approve RAG guidelines, and sign ICD-10 charts.',
    badge: 'PMC Licensed',
    icon: Stethoscope,
  },
  {
    id: 'admin',
    role: 'Admin Governance',
    title: 'Clinic Policies & Audit Chain',
    detail: 'Verify physician licenses, manage RAG knowledge docs, and audit tamper-evident logs.',
    badge: 'SHA-256 Audited',
    icon: ShieldCheck,
  },
] as const

const DOCTOR_PHOTOS = [
  '/images/doctor-1.jpg',
  '/images/doctor-2.jpg',
  '/images/doctor-3.jpg',
]

const HERO_SLIDES = [
  {
    src: '/images/hero-doctor.jpg',
    alt: 'Verified MediFront Physician in Clinic Corridor',
    headlinePhrase: 'Verified Clinical Care',
    title: 'Doctor Command Center',
    subtitle: 'Live Queue KPIs & Verified EHR Authoring',
  },
  {
    src: '/images/hero-consultation.jpg',
    alt: 'Physician Consulting with Outpatient',
    headlinePhrase: 'Precision Scheduling',
    title: 'Patient Web Portal',
    subtitle: 'Slot Scheduling & Read-Only EHR',
  },
  {
    src: '/images/hero-care-team.jpg',
    alt: 'Clinical Team Reviewing Grounded Guidelines',
    headlinePhrase: 'Grounded Post-Care',
    title: 'Grounded Post-Care AI',
    subtitle: 'Cited Guidelines & Safety Refusal Guard',
  },
  {
    src: '/images/clinic-interior.jpg',
    alt: 'MediFront Clinical Reception & Operations',
    headlinePhrase: 'Clinical Governance',
    title: 'Admin Governance',
    subtitle: 'PMC Verification & SHA-256 Audit Chain',
  },
]

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Register & Generate MRN',
    desc: 'Patient registration issues a unique MRN-XXXX identifier and stores blood group and allergy alerts.',
    image: '/images/clinic-interior.jpg',
  },
  {
    step: '02',
    title: 'Book Verified Web Slot',
    desc: 'Select a PMC-verified physician and real-time available slot with 409 conflict & notice guardrails.',
    image: '/images/hero-doctor.jpg',
  },
  {
    step: '03',
    title: 'Physician EHR Encounter',
    desc: 'Doctor manages Checked-In/Consultation queue status and signs vitals, ICD-10 diagnosis, and Rx.',
    image: '/images/hero-consultation.jpg',
  },
  {
    step: '04',
    title: 'Grounded Post-Care AI',
    desc: 'Patients ask educational recovery questions with source citations, dosage refusals, and staff callbacks.',
    image: '/images/hero-care-team.jpg',
  },
]

export const LoginPage: React.FC<LoginPageProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [publicDoctors, setPublicDoctors] = useState<DoctorSummary[]>([])
  const [doctorsLoaded, setDoctorsLoaded] = useState(false)
  const [activeSlide, setActiveSlide] = useState(0)
  const [sliderPaused, setSliderPaused] = useState(false)
  const [activeRoleCard, setActiveRoleCard] = useState(0)
  const [doctorFilter, setDoctorFilter] = useState('All')
  const [doctorSearch, setDoctorSearch] = useState('')

  // Login state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Register state
  const [regForm, setRegForm] = useState<RegisterPayload>({
    full_name: '',
    email: '',
    password: '',
    phone: '',
    gender: '',
    blood_group: '',
    allergies: '',
  })

  useEffect(() => {
    schedulingApi
      .getDoctors()
      .then((docs) => {
        setPublicDoctors(docs)
        setDoctorsLoaded(true)
      })
      .catch(() => {
        setPublicDoctors([])
        setDoctorsLoaded(false)
      })
  }, [])

  useEffect(() => {
    if (sliderPaused) return
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length)
    }, 4500)
    return () => window.clearInterval(timer)
  }, [sliderPaused])

  useEffect(() => {
    const roleTimer = window.setInterval(() => {
      setActiveRoleCard((prev) => (prev + 1) % ROLE_ANIMATION_CARDS.length)
    }, 3800)
    return () => window.clearInterval(roleTimer)
  }, [])

  const specialtiesList = useMemo(() => {
    const unique = Array.from(
      new Set(publicDoctors.map((d) => d.specialty).filter(Boolean))
    )
    return ['All', ...unique]
  }, [publicDoctors])

  const filteredDoctors = useMemo(() => {
    return publicDoctors.filter((doc) => {
      const matchesTab =
        doctorFilter === 'All' || doc.specialty === doctorFilter
      const query = doctorSearch.trim().toLowerCase()
      const matchesSearch =
        !query ||
        doc.full_name.toLowerCase().includes(query) ||
        doc.specialty.toLowerCase().includes(query)
      return matchesTab && matchesSearch
    })
  }, [publicDoctors, doctorFilter, doctorSearch])

  const scrollToAuth = (targetMode: 'login' | 'register' = 'login') => {
    setMode(targetMode)
    const el = document.getElementById('auth-portal')
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccessMsg(null)
    setLoading(true)
    try {
      const res = await authApi.login(email.trim(), password)
      saveAuthSession(res.access_token, res.user)
      onAuthenticated(res.user)
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password.'))
    } finally {
      setLoading(false)
    }
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccessMsg(null)
    setLoading(true)
    try {
      const payload: RegisterPayload = {
        full_name: regForm.full_name.trim(),
        email: regForm.email.trim(),
        password: regForm.password,
      }
      if (regForm.phone?.trim()) payload.phone = regForm.phone.trim()
      if (regForm.gender?.trim()) payload.gender = regForm.gender.trim()
      if (regForm.blood_group?.trim())
        payload.blood_group = regForm.blood_group.trim()
      if (regForm.allergies?.trim()) payload.allergies = regForm.allergies.trim()

      const res = await authApi.register(payload)

      if (res.access_token && res.user) {
        saveAuthSession(res.access_token, res.user)
        onAuthenticated(res.user)
        return
      }

      const generatedMrn = res.mrn || res.user?.mrn
      setSuccessMsg(
        generatedMrn
          ? `Patient account created! Assigned Medical Record Number: ${generatedMrn}. You can now sign in.`
          : 'Patient account created! You can now sign in with your credentials.'
      )
      setEmail(payload.email)
      setPassword(payload.password)
      setMode('login')
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to register patient account.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F7F6] text-slate-900">
      {/* Top Utility Bar (Deep Forest Green) */}
      <div className="bg-[#1B3B35] text-emerald-100/90 text-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
              MediFront AI · Verified Clinical Care &amp; Grounded Post-Care
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-emerald-100/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse" />
              RBAC Protected
            </span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">PMC Verified Physicians</span>
          </div>
        </div>
      </div>

      {/* Main Sticky Header Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1B3B35] text-emerald-300">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                MediFront AI
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Clinical Operations &amp; Post-Care
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 lg:flex">
            <a href="#home" className="hover:text-[#1B3B35]">
              Overview
            </a>
            <a href="#modules" className="hover:text-[#1B3B35]">
              Modules
            </a>
            <a href="#workflow" className="hover:text-[#1B3B35]">
              Workflow
            </a>
            <a href="#doctors" className="hover:text-[#1B3B35]">
              Physicians
            </a>
            <a href="#auth-portal" className="hover:text-[#1B3B35]">
              Portal Login
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => scrollToAuth('login')}
              className="btn-secondary !py-2 text-xs sm:text-sm"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => scrollToAuth('register')}
              className="btn-primary !rounded-full !px-5 !py-2 text-xs sm:text-sm"
            >
              Register Patient
            </button>
          </div>
        </div>
      </header>

      {/* SECTION 1: FULL-BLEED SLIDING HERO SHOWCASE */}
      <section
        id="home"
        className="group relative min-h-[520px] overflow-hidden border-b border-[#E2E8F0] bg-[#142D28] lg:min-h-[560px]"
        onMouseEnter={() => setSliderPaused(true)}
        onMouseLeave={() => setSliderPaused(false)}
      >
        {/* Full-Width Sliding Background Images */}
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="flex h-full w-full transition-transform duration-700 ease-in-out"
            style={{ transform: `translateX(-${activeSlide * 100}%)` }}
          >
            {HERO_SLIDES.map((slide, idx) => (
              <div
                key={slide.src}
                className="h-full w-full shrink-0 overflow-hidden"
              >
                <img
                  src={slide.src}
                  alt={slide.alt}
                  className={`h-full w-full object-cover object-top transition-transform duration-[4500ms] ease-out ${
                    activeSlide === idx ? 'scale-[1.04]' : 'scale-100'
                  }`}
                />
              </div>
            ))}
          </div>
          <div className="absolute inset-0 bg-gradient-to-r from-[#0E201C]/95 via-[#142D28]/82 to-[#1B3B35]/25" />
        </div>

        {/* Left / Right Hero Slider Controls */}
        <button
          type="button"
          onClick={() =>
            setActiveSlide(
              (prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length
            )
          }
          aria-label="Previous hero slide"
          className="absolute left-3 top-1/2 z-20 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-[#142D28]/75 text-white shadow-lg backdrop-blur transition hover:bg-[#1B3B35] sm:opacity-0 sm:group-hover:opacity-100"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() =>
            setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length)
          }
          aria-label="Next hero slide"
          className="absolute right-3 top-1/2 z-20 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-[#142D28]/75 text-white shadow-lg backdrop-blur transition hover:bg-[#1B3B35] sm:opacity-0 sm:group-hover:opacity-100"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        {/* Foreground Hero Content */}
        <div className="relative z-10 mx-auto grid max-w-7xl items-end gap-8 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-20">
          <div className="space-y-6 text-white lg:col-span-7">
            <div className="animate-fade-up flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/35 bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-200 backdrop-blur-sm">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                24/7 Clinical Care
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                <Stethoscope className="h-3.5 w-3.5 text-emerald-300" />
                PMC Verified Physicians
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                Grounded Post-Care AI
              </span>
            </div>

            <h1 className="animate-fade-up-1 text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl lg:text-[50px]">
              Clinical Operations &amp;{' '}
              <span
                key={activeSlide}
                className="animate-text-swap animate-text-shimmer inline-block"
              >
                {HERO_SLIDES[activeSlide].headlinePhrase}
              </span>
            </h1>

            <p className="animate-fade-up-2 max-w-xl text-base leading-relaxed text-emerald-50/85">
              Role-isolated outpatient scheduling, physician-signed ICD-10 EHR
              records, educational RAG recovery guidance, and SHA-256 audit
              governance.
            </p>

            {/* 3 SRDS-Aligned Architecture Metrics */}
            <div className="animate-fade-up-2 grid max-w-md grid-cols-3 gap-4 border-y border-white/20 py-4">
              <div>
                <div className="text-xl font-bold text-white">3 Roles</div>
                <div className="text-xs text-emerald-100/75">
                  Patient · Doctor · Admin
                </div>
              </div>
              <div>
                <div className="text-xl font-bold text-white">MRN-XXXX</div>
                <div className="text-xs text-emerald-100/75">
                  Verified EHR Records
                </div>
              </div>
              <div>
                <div className="text-xl font-bold text-white">SHA-256</div>
                <div className="text-xs text-emerald-100/75">
                  Hash-Chained Audit
                </div>
              </div>
            </div>

            <div className="animate-fade-up-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollToAuth('login')}
                className="inline-flex items-center gap-2 rounded-full bg-[#1B3B35] px-6 py-3 text-sm font-bold text-white shadow-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#142D28] active:scale-[0.98]"
              >
                Sign In to Portal
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollToAuth('register')}
                className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/20 active:scale-[0.98]"
              >
                Register Patient (MRN)
              </button>
            </div>
          </div>

          {/* Right Bottom Slide Controls & Live Status Pill */}
          <div className="flex flex-col items-start justify-end gap-3 lg:col-span-5 lg:items-end">
            <div className="animate-float-gentle flex items-center gap-3 rounded-2xl border border-white/25 bg-white/95 px-4 py-3 text-slate-900 shadow-lg backdrop-blur">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EEF4F2] text-[#1B3B35]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div key={activeSlide} className="animate-text-swap">
                <div className="text-xs font-bold text-slate-900">
                  {HERO_SLIDES[activeSlide].title}
                </div>
                <div className="text-[11px] text-slate-500">
                  {HERO_SLIDES[activeSlide].subtitle}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 rounded-full bg-slate-900/50 px-3 py-1.5 backdrop-blur-sm">
              {HERO_SLIDES.map((slide, idx) => (
                <button
                  key={slide.src}
                  type="button"
                  onClick={() => setActiveSlide(idx)}
                  aria-label={`Show slide ${idx + 1}: ${slide.title}`}
                  className={`h-2 rounded-full transition-all ${
                    activeSlide === idx
                      ? 'w-6 bg-emerald-300'
                      : 'w-2 bg-white/65 hover:bg-white'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: 30% SRDS CORE WORKSPACE PILLARS */}
      <Reveal className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl bg-[#1B3B35] p-6 text-white shadow-md transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-emerald-100">
              <PhoneCall className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold">Post-Care AI &amp; Escalation</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/85">
              Grounded RAG recovery guidance with source citations, dosage
              refusals, emergency alerts, and staff callback tickets.
            </p>
          </div>

          <div className="rounded-2xl bg-[#142D28] p-6 text-white shadow-md transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-emerald-300">
              <Stethoscope className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold">Doctor Queue &amp; Verified EHR</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/80">
              Today&apos;s queue KPIs, late-standby flags, overrun alerts,
              conflict resolution, and physician-signed ICD-10 charts.
            </p>
          </div>

          <div className="rounded-2xl bg-[#254E46] p-6 text-white shadow-md transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-emerald-100">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold">Admin Governance &amp; Audit</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/85">
              PMC license verification, clinic operational thresholds, RAG
              knowledge base management, and SHA-256 audit logs.
            </p>
          </div>
        </div>
      </Reveal>

      {/* SECTION 3: 30% FEATURED PORTAL MODULES */}
      <section
        id="modules"
        className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-10"
      >
        <Reveal className="text-center max-w-2xl mx-auto">
          <span className="text-xs font-bold uppercase tracking-wider text-[#1B3B35]">
            Clinical Modules
          </span>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Role-Dedicated Clinical Workspaces
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Role-isolated workflows for outpatient scheduling, verified
            electronic health records, and grounded post-care recovery.
          </p>
        </Reveal>

        {/* 2 Featured Photo Cards */}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="clinical-card flex flex-col justify-between overflow-hidden p-6 transition hover:border-[#1B3B35]/35">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF4F2] px-3 py-1 text-xs font-semibold text-[#1B3B35]">
                  <FileHeart className="h-3.5 w-3.5 text-[#1B3B35]" />
                  Patient Portal
                </span>
                <button
                  type="button"
                  onClick={() => scrollToAuth('login')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B3B35] hover:underline"
                >
                  Open Portal
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <h3 className="text-xl font-bold text-slate-900">
                Web Scheduling &amp; Read-Only EHR
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Browse verified physicians, pick real-time slots, view doctor
                reschedule notices, and inspect your vitals &amp; prescriptions.
              </p>
              <ul className="space-y-2 pt-1 text-xs text-slate-600">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  Live slot pills with 409 conflict handling
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  Allergy alerts, vitals KPIs &amp; ICD-10 records
                </li>
              </ul>
            </div>
            <div className="mt-5 h-56 w-full overflow-hidden rounded-2xl border border-[#E2E8F0]">
              <img
                src="/images/hero-consultation.jpg"
                alt="Outpatient consultation"
                className="h-full w-full object-cover object-[center_20%] transition duration-500 hover:scale-[1.02]"
              />
            </div>
          </div>

          <div className="clinical-card flex flex-col justify-between overflow-hidden p-6 transition hover:border-[#1B3B35]/35">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF4F2] px-3 py-1 text-xs font-semibold text-[#1B3B35]">
                  <Stethoscope className="h-3.5 w-3.5 text-[#1B3B35]" />
                  Doctor Command Center
                </span>
                <button
                  type="button"
                  onClick={() => scrollToAuth('login')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B3B35] hover:underline"
                >
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <h3 className="text-xl font-bold text-slate-900">
                Live Queue &amp; Physician-Signed EHR
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Manage checked-in patients, overrun delay alerts, conflict
                resolution, guideline approvals, and clinical EHR authoring.
              </p>
              <ul className="space-y-2 pt-1 text-xs text-slate-600">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  Late / Standby badges &amp; status transitions
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  Approve Doctor Care-Guidelines for RAG indexing
                </li>
              </ul>
            </div>
            <div className="mt-5 h-56 w-full overflow-hidden rounded-2xl border border-[#E2E8F0]">
              <img
                src="/images/hero-care-team.jpg"
                alt="Physicians collaborating with digital EHR"
                className="h-full w-full object-cover object-[center_20%] transition duration-500 hover:scale-[1.02]"
              />
            </div>
          </div>
        </div>

        {/* 3 Centered SRDS Guardrail Pillars */}
        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              icon: CalendarCheck,
              title: 'Slot & Notice Guardrails',
              desc: 'Respects clinic min_notice_minutes, late_grace_minutes, and handles 409 booking conflicts.',
            },
            {
              icon: MessageSquareHeart,
              title: 'Grounded Post-Care AI',
              desc: 'Educational recovery answers from approved guidelines with dosage refusals & emergency alerts.',
            },
            {
              icon: ShieldCheck,
              title: 'Admin Governance & Audit',
              desc: 'PMC verification toggles, user active toggles, cosine threshold settings, and SHA-256 audit trail.',
            },
          ].map((item) => {
            const Icon = item.icon
            return (
              <div
                key={item.title}
                className="clinical-card p-6 text-center space-y-3 hover:-translate-y-1 hover:shadow-md"
              >
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#1B3B35] text-emerald-300">
                  <Icon className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-bold text-slate-900">
                  {item.title}
                </h4>
                <p className="text-xs leading-relaxed text-slate-600">
                  {item.desc}
                </p>
              </div>
            )
          })}
        </div>
      </section>

      {/* SECTION 4: 4-STEP SRDS CLINICAL WORKFLOW */}
      <section
        id="workflow"
        className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8"
      >
        <Reveal>
          <div className="clinical-card p-6 sm:p-10">
            <div className="mb-8 text-center">
              <span className="text-xs font-bold uppercase tracking-wider text-[#1B3B35]">
                Care Workflow
              </span>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
                Clinical Scheduling to Grounded Post-Care
              </h2>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((item) => (
                <div key={item.step} className="group text-center space-y-3">
                  <div className="relative mx-auto h-28 w-28">
                    <img
                      src={item.image}
                      alt={item.title}
                      className="h-28 w-28 rounded-full border-4 border-[#EEF4F2] object-cover object-top shadow-sm transition-transform duration-300 group-hover:scale-105 group-hover:border-[#1B3B35]/30"
                    />
                    <span className="absolute -right-1 top-0 flex h-7 w-7 items-center justify-center rounded-full bg-[#1B3B35] font-mono text-[11px] font-bold text-white shadow transition-transform duration-300 group-hover:scale-110">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-500">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </section>

      {/* SECTION 5: LIVE VERIFIED PHYSICIANS (/scheduling/doctors) */}
      <section
        id="doctors"
        className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8"
      >
        <Reveal className="mb-6 text-center max-w-2xl mx-auto">
          <span className="inline-block rounded-full bg-[#EEF4F2] px-3 py-1 text-xs font-semibold text-[#1B3B35]">
            Verified Physician Roster
          </span>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Clinic Physicians
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            Browse our PMC-verified specialists and reserve available clinic
            slots.
          </p>
        </Reveal>

        {doctorsLoaded && publicDoctors.length > 0 ? (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <div className="flex flex-wrap gap-2">
                {specialtiesList.map((spec) => (
                  <button
                    key={spec}
                    type="button"
                    onClick={() => setDoctorFilter(spec)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      doctorFilter === spec
                        ? 'bg-[#1B3B35] text-white'
                        : 'bg-[#F4F7F6] text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {spec}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={doctorSearch}
                  onChange={(e) => setDoctorSearch(e.target.value)}
                  placeholder="Search doctor or specialty..."
                  className="clinical-input py-2 pl-10 text-xs"
                />
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {filteredDoctors.length === 0 ? (
                <div className="clinical-card md:col-span-2 p-10 text-center">
                  <Stethoscope className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="mt-3 text-sm font-semibold text-slate-800">
                    No verified physicians match your current filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDoctorFilter('All')
                      setDoctorSearch('')
                    }}
                    className="btn-secondary mt-4 text-xs"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                filteredDoctors.map((doc, idx) => (
                  <div
                    key={doc.doctor_id ?? doc.id ?? idx}
                    className="clinical-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center transition-all duration-300 hover:-translate-y-1 hover:border-[#1B3B35]/40 hover:shadow-md"
                  >
                    <div className="flex items-center gap-4">
                      <img
                        src={DOCTOR_PHOTOS[idx % DOCTOR_PHOTOS.length]}
                        alt={doc.full_name}
                        className="h-20 w-20 shrink-0 rounded-2xl border border-[#E2E8F0] object-cover object-top"
                      />
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <ShieldCheck className="h-3 w-3" />
                          PMC Verified
                        </span>
                        <h3 className="mt-1.5 text-base font-bold text-slate-900">
                          {doc.full_name}
                        </h3>
                        <p className="text-xs font-medium text-slate-600">
                          {doc.specialty}
                        </p>
                        <div className="mt-1 font-mono text-[11px] text-slate-500">
                          {doc.pmc_license}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => scrollToAuth('login')}
                      className="btn-primary !px-4 !py-2 text-xs shrink-0"
                    >
                      Book via Portal
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          <div className="clinical-card p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src="/images/doctor-1.jpg"
                alt="Dr. Sara"
                className="h-16 w-16 rounded-2xl border border-[#E2E8F0] object-cover object-top"
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">
                    Verified Physician Roster
                  </span>
                  <span className="rounded-full bg-[#EEF4F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#1B3B35]">
                    PMC Verified
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Sign in as a patient below to browse verified specialists and
                  book available appointment slots.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => scrollToAuth('login')}
              className="btn-primary shrink-0 text-xs"
            >
              Sign In as Patient
            </button>
          </div>
        )}
      </section>

      {/* SECTION 6: SPLIT-SCREEN AUTHENTICATION & DEMO PORTAL */}
      <section
        id="auth-portal"
        className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8"
      >
        <div className="grid overflow-hidden rounded-3xl border border-[#E2E8F0] bg-white shadow-sm lg:grid-cols-12">
          {/* Left Deep Forest Green Hero Panel */}
          <div className="relative flex flex-col justify-between bg-[#1B3B35] p-8 text-white sm:p-10 lg:col-span-5">
            <div className="space-y-5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3 py-1 text-[11px] font-semibold text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                Role-Based Clinical Access (RBAC)
              </span>
              <h2 className="text-3xl font-bold leading-tight">
                Sign In to MediFront AI
              </h2>
              <p className="text-sm leading-relaxed text-emerald-100/80">
                Access your dedicated Patient Portal, Doctor Command Center, or
                Admin Governance Dashboard with role-based security.
              </p>

              <div className="space-y-3 pt-2 text-xs text-emerald-100/85">
                <div className="flex items-center gap-2.5 rounded-xl bg-white/10 p-3">
                  <Stethoscope className="h-4 w-4 shrink-0 text-emerald-300" />
                  <span>
                    <strong>Doctor:</strong> Queue KPIs, conflict resolver &amp;
                    Verified EHR authoring
                  </span>
                </div>
                <div className="flex items-center gap-2.5 rounded-xl bg-white/10 p-3">
                  <FileHeart className="h-4 w-4 shrink-0 text-emerald-300" />
                  <span>
                    <strong>Patient:</strong> Slot booking, read-only EHR &amp;
                    Grounded Post-Care AI
                  </span>
                </div>
                <div className="flex items-center gap-2.5 rounded-xl bg-white/10 p-3">
                  <CalendarCheck className="h-4 w-4 shrink-0 text-emerald-300" />
                  <span>
                    <strong>Admin:</strong> Physician verification, RAG KB &amp;
                    SHA-256 audit log
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8 border-t border-white/15 pt-5 text-xs text-emerald-200/75">
              Protected by Role-Based Access Control &amp; Audit Logging
            </div>
          </div>

          {/* Right Split-Screen Auth Form Card */}
          <div className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-7">
            <div>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-2xl font-bold tracking-tight text-slate-900">
                    {mode === 'login'
                      ? 'Portal Sign In'
                      : 'Patient Registration'}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {mode === 'login'
                      ? 'Access your dedicated clinical workspace securely.'
                      : 'Register to auto-generate a unique MRN-XXXX record.'}
                  </p>
                </div>

                <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F4F7F6] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login')
                      setError(null)
                    }}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                      mode === 'login'
                        ? 'bg-white text-[#1B3B35] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register')
                      setError(null)
                      setSuccessMsg(null)
                    }}
                    className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition ${
                      mode === 'register'
                        ? 'bg-white text-[#1B3B35] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Register Patient
                  </button>
                </div>
              </div>

              {error && (
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@medifront.ai"
                        className="clinical-input pl-10"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="clinical-input pl-10"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary w-full py-3"
                  >
                    {loading ? 'Signing in...' : 'Sign In to Workspace'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Full Name *
                      </label>
                      <div className="relative">
                        <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          required
                          value={regForm.full_name}
                          onChange={(e) =>
                            setRegForm({ ...regForm, full_name: e.target.value })
                          }
                          placeholder="Ayesha Khan"
                          className="clinical-input pl-10"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Email *
                      </label>
                      <input
                        type="email"
                        required
                        value={regForm.email}
                        onChange={(e) =>
                          setRegForm({ ...regForm, email: e.target.value })
                        }
                        placeholder="ayesha@patient.com"
                        className="clinical-input"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Password *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={regForm.password}
                        onChange={(e) =>
                          setRegForm({ ...regForm, password: e.target.value })
                        }
                        placeholder="Min 6 characters"
                        className="clinical-input"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Phone
                      </label>
                      <input
                        type="tel"
                        value={regForm.phone}
                        onChange={(e) =>
                          setRegForm({ ...regForm, phone: e.target.value })
                        }
                        placeholder="+92 300 1234567"
                        className="clinical-input"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Gender
                      </label>
                      <select
                        value={regForm.gender}
                        onChange={(e) =>
                          setRegForm({ ...regForm, gender: e.target.value })
                        }
                        className="clinical-input"
                      >
                        <option value="">Select gender</option>
                        <option value="Female">Female</option>
                        <option value="Male">Male</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Blood Group
                      </label>
                      <select
                        value={regForm.blood_group}
                        onChange={(e) =>
                          setRegForm({ ...regForm, blood_group: e.target.value })
                        }
                        className="clinical-input"
                      >
                        <option value="">Select blood group</option>
                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(
                          (bg) => (
                            <option key={bg} value={bg}>
                              {bg}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Known Allergies (Optional)
                    </label>
                    <input
                      type="text"
                      value={regForm.allergies}
                      onChange={(e) =>
                        setRegForm({ ...regForm, allergies: e.target.value })
                      }
                      placeholder="e.g., Penicillin, Sulfa drugs (or None)"
                      className="clinical-input"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary w-full py-3"
                  >
                    <UserPlus className="h-4 w-4" />
                    {loading
                      ? 'Creating Patient Record...'
                      : 'Register & Generate MRN'}
                  </button>
                </form>
              )}
            </div>

            {/* Animated Clinical Workspace Showcase Card */}
            <div className="mt-7 border-t border-white/10 pt-6">
              <div className="relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-gradient-to-br from-[#F4F7F6] via-white to-[#EEF4F2] p-4 shadow-sm transition-all duration-300 hover:border-[#1B3B35]/35 hover:shadow-md">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1B3B35]">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    Clinical Platform Highlights
                  </span>
                  <div className="flex items-center gap-1.5">
                    {ROLE_ANIMATION_CARDS.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveRoleCard(idx)}
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-all duration-200 ${
                          activeRoleCard === idx
                            ? 'bg-[#1B3B35] text-white shadow-sm'
                            : 'bg-white text-slate-600 border border-[#E2E8F0] hover:border-[#1B3B35]/40'
                        }`}
                      >
                        {item.role.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>

                {(() => {
                  const current = ROLE_ANIMATION_CARDS[activeRoleCard]
                  const RoleIcon = current.icon
                  return (
                    <div
                      key={current.id}
                      className="animate-fade-up flex items-start gap-3.5 rounded-xl border border-[#E2E8F0] bg-white p-3.5"
                    >
                      <div className="animate-float-gentle flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1B3B35] text-emerald-300 shadow-sm">
                        <RoleIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="animate-text-swap flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {current.title}
                          </span>
                          <span className="rounded-full bg-[#EEF4F2] px-2.5 py-0.5 text-[10px] font-semibold text-[#1B3B35]">
                            {current.badge}
                          </span>
                        </div>
                        <p className="animate-fade-up-1 mt-1 text-xs leading-relaxed text-slate-600">
                          {current.detail}
                        </p>
                      </div>
                    </div>
                  )
                })()}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* COMPACT 30% SRDS CLINICAL FOOTER */}
      <footer className="bg-[#142D28] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 text-emerald-300" />
            <span className="font-bold">MediFront AI</span>
            <span className="text-emerald-100/70">
              · Clinical Operations, Verified EHR &amp; Grounded Post-Care
            </span>
          </div>
          <div className="text-emerald-100/70">
            Educational post-care guidance only — not a substitute for
            emergency care.
          </div>
        </div>
      </footer>
    </div>
  )
}
