import React, { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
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
  XCircle,
} from 'lucide-react'
import {
  authApi,
  extractErrorMessage,
  saveAuthSession,
  schedulingApi,
} from '../api/client'
import { Reveal } from '../components/Reveal'
import type { DoctorSummary, RegisterPayload, User } from '../types'
import { getDoctorPhoto } from '../utils/format'

interface LoginPageProps {
  onAuthenticated: (user: User) => void
}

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
    headlinePhrase: 'Clinic Administration',
    title: 'Admin Portal',
    subtitle: 'Physician Verification & Clinic Operations',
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
  const [doctorFilter, setDoctorFilter] = useState('All')
  const [doctorSearch, setDoctorSearch] = useState('')

  // Login state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)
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
  })
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showRegPassword, setShowRegPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordHovered, setPasswordHovered] = useState(false)
  const [passwordFocused, setPasswordFocused] = useState(false)

  const passwordRules = useMemo(
    () => [
      {
        id: 'len',
        label: 'At least 8 characters',
        met: regForm.password.length >= 8,
      },
      {
        id: 'upper',
        label: 'At least 1 uppercase letter (A-Z)',
        met: /[A-Z]/.test(regForm.password),
      },
      {
        id: 'lower',
        label: 'At least 1 lowercase letter (a-z)',
        met: /[a-z]/.test(regForm.password),
      },
      {
        id: 'num',
        label: 'At least 1 number (0-9)',
        met: /[0-9]/.test(regForm.password),
      },
      {
        id: 'special',
        label: 'At least 1 special symbol (!@#$...)',
        met: /[^A-Za-z0-9]/.test(regForm.password),
      },
    ],
    [regForm.password]
  )
  const allPasswordRulesMet = passwordRules.every((r) => r.met)
  const showPasswordRules = passwordHovered || passwordFocused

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

    if (!allPasswordRulesMet) {
      setPasswordFocused(true)
      setError(
        'Password must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, 1 number (0-9), and 1 special symbol.'
      )
      return
    }
    if (regForm.password !== confirmPassword) {
      setError('Password and Confirm Password do not match.')
      return
    }

    setLoading(true)
    try {
      const payload: RegisterPayload = {
        full_name: regForm.full_name.trim(),
        email: regForm.email.trim(),
        password: regForm.password,
      }
      if (regForm.phone?.trim()) payload.phone = regForm.phone.trim()
      if (regForm.gender?.trim()) payload.gender = regForm.gender.trim()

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
              Role-Protected Access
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
          <div className="absolute inset-0 bg-[#0F3D2E]/80" />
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
              Seamless outpatient scheduling, doctor-verified health records,
              guided post-care support, and secure clinic operations.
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
                <div className="text-xl font-bold text-white">Verified</div>
                <div className="text-xs text-emerald-100/75">
                  PMC &amp; Clinic Privacy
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

      {/* CORE WORKSPACE PILLARS */}
      <Reveal className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="clinical-card p-6">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[#CBD8D1] bg-[#F2F6F4] text-[#0F3D2E]">
              <PhoneCall className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Post-Care AI &amp; Callbacks</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Verified recovery guidance with source citations, safety checks,
              urgent alerts, and direct staff callback requests.
            </p>
          </div>

          <div className="clinical-card p-6">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[#CBD8D1] bg-[#F2F6F4] text-[#0F3D2E]">
              <Stethoscope className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Doctor Queue &amp; Verified EHR</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              Today&apos;s queue tracking, late-standby flags, delay notices,
              conflict resolution, and physician-signed clinical charts.
            </p>
          </div>

          <div className="clinical-card p-6">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-[#CBD8D1] bg-[#F2F6F4] text-[#0F3D2E]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Clinic Operations &amp; Records</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              PMC license verification, scheduling policies, care guide
              management, and clinic activity logs.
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
                  Approve Doctor Care-Guidelines for patient use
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
              title: 'Clinic Operations & Oversight',
              desc: 'PMC verification toggles, user active toggles, care matching settings, and activity records.',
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
                    className="clinical-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center transition-colors duration-150 hover:border-[#0F3D2E]/40"
                  >
                    <div className="flex items-center gap-4">
                      <img
                        src={getDoctorPhoto(doc.doctor_id ?? idx + 1, {
                          avatarUrl: doc.avatar_url,
                          gender: doc.gender,
                          fullName: doc.full_name,
                        })}
                        alt={doc.full_name}
                        className="h-20 w-20 shrink-0 rounded-xl border border-[#E2E8F0] object-cover object-top"
                      />
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#CBD8D1] bg-[#F2F6F4] px-2 py-0.5 text-[11px] font-medium text-[#0F3D2E]">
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
          {/* Left Deep Forest Green Doctor Visual Panel */}
          <div className="relative min-h-[320px] overflow-hidden bg-[#1B3B35] text-white lg:col-span-5">
            <img
              src="/images/hero-doctor.jpg"
              alt="MediFront AI Physician"
              className="h-full w-full object-cover object-top"
            />
            <div className="absolute inset-0 bg-[#0F3D2E]/40" />
            <div className="absolute inset-x-0 bottom-0 p-8 sm:p-10">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-[#1B3B35]/80 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-sm">
                <Stethoscope className="h-3.5 w-3.5" />
                MediFront AI Clinic
              </div>
              <h2 className="mt-3 text-2xl font-bold leading-tight text-white sm:text-3xl">
                {mode === 'login' ? 'Welcome Back' : 'Create Patient Account'}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/90 sm:text-sm">
                Compassionate outpatient care, verified health records, and
                post-care support in one place.
              </p>
            </div>
          </div>

          {/* Right Split-Screen Auth Form Card */}
          <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-7">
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
                      ? 'Sign in with your registered email and password.'
                      : 'Fill in your details below to register as a patient.'}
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
                      Email Address <span className="font-bold text-rose-600">*</span>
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
                      Password <span className="font-bold text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="clinical-input pl-10 pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      >
                        {showLoginPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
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
                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Full Name <span className="font-bold text-rose-600">*</span>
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
                        Email <span className="font-bold text-rose-600">*</span>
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
                    <div
                      className="relative"
                      onMouseEnter={() => setPasswordHovered(true)}
                      onMouseLeave={() => setPasswordHovered(false)}
                    >
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Password <span className="font-bold text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={regForm.password}
                          onFocus={() => setPasswordFocused(true)}
                          onBlur={() => setPasswordFocused(false)}
                          onChange={(e) =>
                            setRegForm({ ...regForm, password: e.target.value })
                          }
                          placeholder="Min 8 strong characters"
                          className="clinical-input pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        >
                          {showRegPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>

                      {showPasswordRules && (
                        <div className="mt-2 rounded-xl border border-[#E2E8F0] bg-[#F4F7F6] p-3 shadow-sm">
                          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                            Password Requirements
                          </p>
                          <ul className="space-y-1 text-xs">
                            {passwordRules.map((rule) => (
                              <li
                                key={rule.id}
                                className={`flex items-center gap-1.5 ${
                                  rule.met ? 'text-emerald-700 font-medium' : 'text-slate-600'
                                }`}
                              >
                                {rule.met ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                ) : (
                                  <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                                )}
                                <span>{rule.label}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Confirm Password <span className="font-bold text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          className="clinical-input pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {confirmPassword.length > 0 && (
                        <p
                          className={`mt-1.5 text-xs font-medium ${
                            confirmPassword === regForm.password
                              ? 'text-emerald-700'
                              : 'text-rose-600'
                          }`}
                        >
                          {confirmPassword === regForm.password
                            ? 'Passwords match.'
                            : 'Passwords do not match.'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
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
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary w-full py-3"
                  >
                    <UserPlus className="h-4 w-4" />
                    {loading
                      ? 'Creating Patient Account...'
                      : 'Create Patient Account'}
                  </button>
                </form>
              )}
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
