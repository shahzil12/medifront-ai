import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
  Loader2,
  Lock,
  Mail,
  MessageSquareHeart,
  PhoneCall,
  Search,
  ShieldCheck,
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
import { SelectMenu } from '../components/SelectMenu'
import type { DoctorSummary, RegisterPayload, User } from '../types'
import { getDoctorPhoto, handleDoctorPhotoError } from '../utils/format'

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
    title: 'Register Patient Account',
    desc: 'Create your patient profile and keep your basic contact, blood group, and allergy details in one place.',
    image: '/images/clinic-interior.jpg',
  },
  {
    step: '02',
    title: 'Book Clinic Appointment',
    desc: 'Choose a clinic physician and reserve an available appointment slot directly from the portal.',
    image: '/images/hero-doctor.jpg',
  },
  {
    step: '03',
    title: 'Clinic Visit & Care Notes',
    desc: 'Staff record your visit vitals and your physician documents diagnosis, prescriptions, and care notes.',
    image: '/images/hero-consultation.jpg',
  },
  {
    step: '04',
    title: 'Post-Care Support',
    desc: 'Review your post-visit care instructions, ask follow-up questions, or request a staff callback when needed.',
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
  const filterBarRef = useRef<HTMLDivElement | null>(null)
  const filterBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [filterUnderlineX, setFilterUnderlineX] = useState(0)
  const [filterHasBar, setFilterHasBar] = useState(false)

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

  useLayoutEffect(() => {
    const activeBtn = filterBtnRefs.current[doctorFilter]
    if (!activeBtn || !filterBarRef.current) {
      setFilterHasBar(false)
      return
    }
    setFilterUnderlineX(activeBtn.offsetLeft + activeBtn.offsetWidth / 2 - 14)
    setFilterHasBar(true)
  }, [doctorFilter, specialtiesList])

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
    <div className="min-h-screen bg-surface text-ink">
      {/* Top Utility Bar */}
      <div className="bg-brand text-white/90 text-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-tint" strokeWidth={1.5} />
              MediFront AI · Verified Clinical Care &amp; Grounded Post-Care
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs text-white/80">
            <span>Role-Protected Access</span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">PMC Verified Physicians</span>
          </div>
        </div>
      </div>

      {/* Main Sticky Header Navbar */}
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[6px] bg-brand text-surface">
              <Activity className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div>
              <span className="text-base font-semibold tracking-[-0.02em] text-brand">
                MediFront AI
              </span>
              <span className="block text-xs text-muted">
                Clinical Operations &amp; Post-Care
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-medium text-muted lg:flex">
            <a href="#home" className="transition-colors duration-150 hover:text-brand hover:underline decoration-accent underline-offset-4">
              Overview
            </a>
            <a href="#doctors" className="transition-colors duration-150 hover:text-brand hover:underline decoration-accent underline-offset-4">
              Physicians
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
              className="btn-primary !px-4 !py-2 text-xs sm:text-sm"
            >
              Register Patient
            </button>
          </div>
        </div>
      </header>

      {/* SECTION 1: FULL-BLEED SLIDING HERO SHOWCASE */}
      <section
        id="home"
        className="group relative min-h-[540px] overflow-hidden border-b border-line bg-brand lg:min-h-[580px]"
        onMouseEnter={() => setSliderPaused(true)}
        onMouseLeave={() => setSliderPaused(false)}
      >
        {/* Full-Width Sliding Background Images */}
        <div className="absolute inset-0 overflow-hidden">
          <div
            className="flex h-full w-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ transform: `translateX(-${activeSlide * 100}%)` }}
          >
            {HERO_SLIDES.map((slide) => (
              <div
                key={slide.src}
                className="h-full w-full shrink-0 overflow-hidden"
              >
                <img
                  src={slide.src}
                  alt={slide.alt}
                  className="h-full w-full object-cover"
                  style={{ objectPosition: '70% center' }}
                />
              </div>
            ))}
          </div>
          <div aria-hidden="true" className="hero-scrim pointer-events-none absolute inset-0" />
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
          className="absolute left-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/35 bg-brand/80 text-surface transition-opacity duration-150 hover:bg-brand sm:opacity-0 sm:group-hover:opacity-100"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={() =>
            setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length)
          }
          aria-label="Next hero slide"
          className="absolute right-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/35 bg-brand/80 text-surface transition-opacity duration-150 hover:bg-brand sm:opacity-0 sm:group-hover:opacity-100"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
        </button>

        {/* Foreground Hero Content */}
        <div className="relative z-10 mx-auto max-w-7xl px-4 pb-24 pt-14 sm:px-6 lg:px-8 lg:pb-24 lg:pt-20">
          <div className="max-w-[600px] space-y-6 text-surface">
            <div className="animate-fade-up flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/35 px-3 py-1 text-xs font-medium text-surface">
                24/7 Clinical Care
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/35 px-3 py-1 text-xs font-medium text-surface">
                <Stethoscope className="h-3.5 w-3.5 text-surface" strokeWidth={1.5} />
                PMC Verified Physicians
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/35 px-3 py-1 text-xs font-medium text-surface">
                <ShieldCheck className="h-3.5 w-3.5 text-surface" strokeWidth={1.5} />
                Grounded Post-Care AI
              </span>
            </div>

            <h1 className="animate-fade-up-1 text-3xl font-semibold leading-[1.15] tracking-[-0.02em] text-surface sm:text-5xl">
              Clinical Operations &amp;{' '}
              <span
                key={activeSlide}
                className="animate-tab-enter inline-block text-tint"
              >
                {HERO_SLIDES[activeSlide].headlinePhrase}
              </span>
            </h1>

            <p className="animate-fade-up-2 max-w-[540px] text-base leading-relaxed text-white/90">
              Seamless outpatient scheduling, doctor-verified health records,
              guided post-care support, and secure clinic operations.
            </p>

            <div className="animate-fade-up-3 flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => scrollToAuth('login')}
                className="btn-primary border border-white/35 !px-5 !py-2.5 text-sm"
              >
                Sign In to Portal
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => scrollToAuth('register')}
                className="inline-flex items-center gap-2 rounded-[6px] border-[1.5px] border-white/70 px-5 py-2.5 text-sm font-medium text-surface transition-colors duration-150 ease-out hover:bg-white/10 active:scale-[0.98]"
              >
                Register Patient
              </button>
            </div>
          </div>
        </div>

        {/* Carousel Dots — centered cleanly at bottom */}
        <div className="absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2">
          {HERO_SLIDES.map((slide, idx) => (
            <button
              key={slide.src}
              type="button"
              onClick={() => setActiveSlide(idx)}
              aria-label={`Show slide ${idx + 1}: ${slide.title}`}
              className={`h-2 rounded-full transition-colors duration-150 ${
                activeSlide === idx
                  ? 'w-6 bg-surface'
                  : 'w-2 bg-white/50 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      </section>

      {/* CORE WORKSPACE PILLARS */}
      <Reveal className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8">
        <div className="grid gap-5 md:grid-cols-3">
          <div className="clinical-card-interactive rounded-[10px] border border-line bg-tint p-6 transition-[border-color,transform] duration-150 hover:border-accent">
            <div className="flex items-center gap-2.5 border-b border-line pb-3">
              <PhoneCall className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
              <h3 className="text-sm font-semibold text-brand">Post-Care AI &amp; Callbacks</h3>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Verified recovery guidance with source citations, safety checks,
              urgent alerts, and direct staff callback requests.
            </p>
          </div>

          <div className="clinical-card-interactive rounded-[10px] border border-line bg-tint p-6 transition-[border-color,transform] duration-150 hover:border-accent">
            <div className="flex items-center gap-2.5 border-b border-line pb-3">
              <Stethoscope className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
              <h3 className="text-sm font-semibold text-brand">Doctor Queue &amp; Verified EHR</h3>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Today&apos;s queue tracking, late-standby flags, delay notices,
              conflict resolution, and physician-signed clinical charts.
            </p>
          </div>

          <div className="clinical-card-interactive rounded-[10px] border border-line bg-tint p-6 transition-[border-color,transform] duration-150 hover:border-accent">
            <div className="flex items-center gap-2.5 border-b border-line pb-3">
              <ShieldCheck className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
              <h3 className="text-sm font-semibold text-brand">Clinic Operations &amp; Records</h3>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              PMC license verification, scheduling policies, care guide
              management, and clinic activity logs.
            </p>
          </div>
        </div>
      </Reveal>

      {/* SECTION 3: FEATURED PORTAL MODULES */}
      <section
        id="modules"
        className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-10"
      >
        <Reveal className="max-w-2xl">
          <span className="text-xs font-medium text-accent">
            Clinical Modules
          </span>
          <h2 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-brand sm:text-3xl">
            Role-Dedicated Clinical Workspaces
          </h2>
          <p className="mt-2 text-sm text-muted">
            Role-isolated workflows for outpatient scheduling, verified
            electronic health records, and grounded post-care recovery.
          </p>
        </Reveal>

        {/* 2 Featured Photo Cards */}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="clinical-card-interactive flex flex-col justify-between overflow-hidden rounded-[10px] border border-line bg-tint p-6 transition-[border-color,transform] duration-150 hover:border-accent">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-0.5 text-xs font-medium text-brand">
                  <FileHeart className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
                  Patient Portal
                </span>
                <button
                  type="button"
                  onClick={() => scrollToAuth('login')}
                  className="btn-primary !px-3.5 !py-1.5 text-xs"
                >
                  Open Portal
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
              <h3 className="text-lg font-semibold text-ink">
                Appointments &amp; Health Records
              </h3>
              <p className="text-sm leading-relaxed text-muted">
                Browse clinic physicians, pick an available appointment time,
                view schedule updates, and review your visit records.
              </p>
              <ul className="space-y-2 pt-1 text-xs text-muted">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                  View open time slots and manage upcoming visits
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                  Read recorded vitals, prescriptions, and visit instructions
                </li>
              </ul>
            </div>
            <div className="mt-5 h-56 w-full overflow-hidden rounded-[6px] border border-line bg-surface">
              <img
                src="/images/hero-consultation.jpg"
                alt="Outpatient consultation"
                className="h-full w-full object-cover object-[center_20%]"
              />
            </div>
          </div>

          <div className="clinical-card-interactive flex flex-col justify-between overflow-hidden rounded-[10px] border border-line bg-tint p-6 transition-[border-color,transform] duration-150 hover:border-accent">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-0.5 text-xs font-medium text-brand">
                  <Stethoscope className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
                  Doctor Command Center
                </span>
                <button
                  type="button"
                  onClick={() => scrollToAuth('login')}
                  className="btn-primary !px-3.5 !py-1.5 text-xs"
                >
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
              <h3 className="text-lg font-semibold text-ink">
                Daily Queue &amp; Clinical Notes
              </h3>
              <p className="text-sm leading-relaxed text-muted">
                Review today&apos;s scheduled patients, update visit status,
                write consultation notes, and review clinic care guides.
              </p>
              <ul className="space-y-2 pt-1 text-xs text-muted">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                  Manage daily check-ins, schedules, and delay updates
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                  Record clinical charts and approve patient care guides
                </li>
              </ul>
            </div>
            <div className="mt-5 h-56 w-full overflow-hidden rounded-[6px] border border-line bg-surface">
              <img
                src="/images/hero-care-team.jpg"
                alt="Physicians collaborating with digital EHR"
                className="h-full w-full object-cover object-[center_20%]"
              />
            </div>
          </div>
        </div>

        {/* 3 Clinic Operations Highlights */}
        <Reveal delayMs={80}>
          <div className="grid gap-5 md:grid-cols-3">
            {[
              {
                icon: CalendarCheck,
                title: 'Appointment Scheduling',
                desc: 'Book and manage clinic visits using available physician schedules and clinic booking rules.',
              },
              {
                icon: MessageSquareHeart,
                title: 'Post-Visit Guidance',
                desc: 'Read post-care information from clinic-approved guides and request a staff callback when needed.',
              },
              {
                icon: ShieldCheck,
                title: 'Clinic Administration',
                desc: 'Tools for reviewing physician profiles, managing clinic settings, and keeping activity records.',
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.title}
                  className="clinical-card-interactive flex flex-col justify-between rounded-[10px] border border-line bg-tint p-6 transition-[border-color,transform] duration-150 hover:border-accent"
                >
                  <div>
                    <div className="flex items-center gap-2.5 border-b border-line pb-3">
                      <Icon className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                      <h4 className="text-sm font-semibold text-brand">
                        {item.title}
                      </h4>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-muted">
                      {item.desc}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        </Reveal>
      </section>

      {/* SECTION 4: 4-STEP SRDS CLINICAL WORKFLOW */}
      <section
        id="workflow"
        className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 lg:px-8"
      >
        <Reveal>
          <div className="clinical-card p-6 sm:p-10">
            <div className="mb-8">
              <span className="text-xs font-medium text-accent">
                Care Workflow
              </span>
              <h2 className="mt-1.5 text-2xl font-semibold tracking-[-0.02em] text-brand">
                Clinical Scheduling to Grounded Post-Care
              </h2>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_STEPS.map((item) => (
                <div key={item.step} className="space-y-3 border-t border-line pt-4">
                  <div className="flex items-center gap-3">
                    <img
                      src={item.image}
                      alt={item.title}
                      className="h-12 w-12 shrink-0 rounded-full border border-line object-cover object-top"
                    />
                    <span className="inline-flex items-center rounded-full border border-line bg-tint px-2.5 py-0.5 font-mono text-xs font-medium text-brand">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-ink">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted">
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
        className="mx-auto max-w-7xl px-4 pb-14 sm:px-6 lg:px-8"
      >
        <Reveal className="mb-6 max-w-2xl">
          <span className="inline-block rounded-full border border-line bg-tint px-3 py-0.5 text-xs font-medium text-brand">
            Verified Physician Roster
          </span>
          <h2 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-brand sm:text-3xl">
            Clinic Physicians
          </h2>
          <p className="mt-1.5 text-sm text-muted">
            Browse our PMC-verified specialists and reserve available clinic
            slots.
          </p>
        </Reveal>

        {doctorsLoaded && publicDoctors.length > 0 ? (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-line bg-surface p-4">
              <div ref={filterBarRef} className="relative flex flex-wrap gap-1.5 pb-1.5">
                {filterHasBar && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-7 rounded-full bg-brand transition-transform duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ transform: `translateX(${filterUnderlineX}px)` }}
                  />
                )}
                {specialtiesList.map((spec) => (
                  <button
                    key={spec}
                    ref={(el) => {
                      filterBtnRefs.current[spec] = el
                    }}
                    type="button"
                    onClick={() => setDoctorFilter(spec)}
                    className={`rounded-[6px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      doctorFilter === spec
                        ? 'bg-tint font-semibold text-brand'
                        : 'text-muted hover:bg-tint-soft hover:text-ink'
                    }`}
                  >
                    {spec}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-icon" strokeWidth={1.5} />
                <input
                  type="text"
                  value={doctorSearch}
                  onChange={(e) => setDoctorSearch(e.target.value)}
                  placeholder="Search doctor or specialty..."
                  className="clinical-input py-2 pl-10 text-xs"
                />
              </div>
            </div>

            <div key={doctorFilter} className="animate-tab-enter grid gap-5 md:grid-cols-2">
              {filteredDoctors.length === 0 ? (
                <div className="clinical-card md:col-span-2 p-10 text-center">
                  <Stethoscope className="mx-auto h-6 w-6 text-muted-icon" strokeWidth={1.5} />
                  <p className="mt-3 text-sm font-medium text-ink">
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
                    className="clinical-card clinical-card-interactive flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-4">
                      <img
                        src={getDoctorPhoto(doc.doctor_id ?? idx + 1, {
                          avatarUrl: doc.avatar_url,
                          gender: doc.gender,
                          fullName: doc.full_name,
                        })}
                        alt={doc.full_name}
                        onError={(e) =>
                          handleDoctorPhotoError(e, doc.doctor_id ?? idx + 1, {
                            gender: doc.gender,
                            fullName: doc.full_name,
                          })
                        }
                        className="h-16 w-16 shrink-0 rounded-full border border-line object-cover object-top"
                      />
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-tint px-2.5 py-0.5 text-[11px] font-medium text-brand">
                          <ShieldCheck className="h-3 w-3" strokeWidth={1.5} />
                          PMC Verified
                        </span>
                        <h3 className="mt-1.5 text-base font-semibold text-ink">
                          {doc.full_name}
                        </h3>
                        <p className="text-xs font-medium text-muted">
                          {doc.specialty}
                        </p>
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
          <div className="clinical-card flex flex-col items-center justify-between gap-4 p-6 sm:flex-row">
            <div className="flex items-center gap-4">
              <img
                src="/images/doctor-1.jpg"
                alt="Dr. Sara"
                className="h-16 w-16 rounded-full border border-line object-cover object-top"
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-ink">
                    Verified Physician Roster
                  </span>
                  <span className="rounded-full border border-line bg-tint px-2.5 py-0.5 text-[11px] font-medium text-brand">
                    PMC Verified
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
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
        <div className="grid overflow-hidden rounded-[10px] border border-line bg-surface lg:grid-cols-12">
          {/* Left Dark Blue Doctor Visual Panel */}
          <div className="relative flex min-h-[380px] flex-col justify-end overflow-hidden bg-brand text-surface lg:col-span-5">
            <img
              src="/images/hero-doctor.jpg"
              alt="MediFront AI Physician"
              className="absolute inset-0 h-full w-full object-cover object-top"
            />
            <div aria-hidden="true" className="auth-panel-scrim pointer-events-none absolute inset-0" />
            <div className="relative z-10 p-8 sm:p-10">
              <div className="inline-flex w-fit items-center gap-2 rounded-full border border-white/40 bg-brand/60 px-3 py-1 text-xs font-medium text-surface">
                <Stethoscope className="h-3.5 w-3.5" strokeWidth={1.5} />
                MediFront AI Clinic
              </div>
              <h2 className="mt-3 text-2xl font-semibold leading-[1.2] tracking-[-0.02em] text-surface sm:text-3xl">
                {mode === 'login' ? 'Welcome Back' : 'Create Patient Account'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-white/90">
                {mode === 'login'
                  ? 'Access appointments, verified physician charts, and grounded post-care recovery guidance.'
                  : 'Register once to receive your clinic MRN and book verified outpatient slots online.'}
              </p>
            </div>
          </div>

          {/* Right Split-Screen Auth Form Card */}
          <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-7">
            <div>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-2xl font-semibold tracking-[-0.02em] text-brand">
                    {mode === 'login'
                      ? 'Portal Sign In'
                      : 'Patient Registration'}
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    {mode === 'login'
                      ? 'Sign in with your registered email and password.'
                      : 'Fill in your details below to register as a patient.'}
                  </p>
                </div>

                {/* Transform-based Sliding Auth Tab Switcher */}
                <div className="relative inline-grid grid-cols-2 rounded-[6px] border border-line bg-tint p-1">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-[6px] bg-brand transition-transform duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                      transform:
                        mode === 'login' ? 'translateX(0%)' : 'translateX(100%)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login')
                      setError(null)
                    }}
                    className={`relative z-10 rounded-[6px] px-4 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      mode === 'login'
                        ? 'text-surface'
                        : 'text-brand hover:text-brand-hover'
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
                    className={`relative z-10 rounded-[6px] px-4 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      mode === 'register'
                        ? 'text-surface'
                        : 'text-brand hover:text-brand-hover'
                    }`}
                  >
                    Register Patient
                  </button>
                </div>
              </div>

              {error && (
                <div className="animate-notice-in mb-4 flex items-start gap-2.5 rounded-[6px] border border-status-danger bg-status-danger px-4 py-3 text-sm font-medium text-surface">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="animate-notice-in mb-4 flex items-start gap-2.5 rounded-[6px] border border-status-success bg-status-success px-4 py-3 text-sm font-medium text-surface">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <span>{successMsg}</span>
                </div>
              )}

              {mode === 'login' ? (
                <form key="login" onSubmit={handleLoginSubmit} className="animate-tab-enter space-y-4">
                  <div>
                    <label className="clinical-label">
                      Email Address <span className="text-status-danger">*</span>
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-icon" strokeWidth={1.5} />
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
                    <label className="clinical-label">
                      Password <span className="text-status-danger">*</span>
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-icon" strokeWidth={1.5} />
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
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-icon hover:text-ink"
                        aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      >
                        {showLoginPassword ? (
                          <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                        ) : (
                          <Eye className="h-4 w-4" strokeWidth={1.5} />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    aria-label={loading ? 'Signing in' : undefined}
                    className="btn-primary min-h-[42px] w-full py-2.5"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <>
                        Sign In
                        <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form key="register" onSubmit={handleRegisterSubmit} className="animate-tab-enter space-y-4">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div>
                      <label className="clinical-label">
                        Full Name <span className="text-status-danger">*</span>
                      </label>
                      <div className="relative">
                        <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-icon" strokeWidth={1.5} />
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
                      <label className="clinical-label">
                        Email <span className="text-status-danger">*</span>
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
                      <label className="clinical-label">
                        Password <span className="text-status-danger">*</span>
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
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-icon hover:text-ink"
                          aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        >
                          {showRegPassword ? (
                            <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                          ) : (
                            <Eye className="h-4 w-4" strokeWidth={1.5} />
                          )}
                        </button>
                      </div>

                      {showPasswordRules && (
                        <div className="animate-notice-in mt-2 rounded-[6px] border border-line bg-tint p-3">
                          <p className="mb-1.5 text-xs font-medium text-ink">
                            Password Requirements
                          </p>
                          <ul className="space-y-1 text-xs">
                            {passwordRules.map((rule) => (
                              <li
                                key={rule.id}
                                className={`flex items-center gap-1.5 ${
                                  rule.met ? 'font-medium text-status-success' : 'text-muted'
                                }`}
                              >
                                {rule.met ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-status-success" strokeWidth={1.5} />
                                ) : (
                                  <XCircle className="h-3.5 w-3.5 shrink-0 text-status-danger" strokeWidth={1.5} />
                                )}
                                <span>{rule.label}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="clinical-label">
                        Confirm Password <span className="text-status-danger">*</span>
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
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-icon hover:text-ink"
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                          ) : (
                            <Eye className="h-4 w-4" strokeWidth={1.5} />
                          )}
                        </button>
                      </div>
                      {confirmPassword.length > 0 && (
                        <p
                          className={`mt-1.5 text-xs font-medium ${
                            confirmPassword === regForm.password
                              ? 'text-status-success'
                              : 'text-status-danger'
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
                      <label className="clinical-label">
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
                      <label className="clinical-label">
                        Gender
                      </label>
                      <SelectMenu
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
                      </SelectMenu>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    aria-label={loading ? 'Creating patient account' : undefined}
                    className="btn-primary min-h-[42px] w-full py-2.5"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                    ) : (
                      <>
                        <UserPlus className="h-4 w-4" strokeWidth={1.5} />
                        Create Patient Account
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* COMPACT CLINICAL FOOTER */}
      <footer className="bg-brand text-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 text-tint" strokeWidth={1.5} />
            <span className="font-semibold">MediFront AI</span>
            <span className="text-white/80">
              · Clinical Operations, Verified EHR &amp; Grounded Post-Care
            </span>
          </div>
          <div className="text-white/75">
            Educational post-care guidance only — not a substitute for
            emergency care.
          </div>
        </div>
      </footer>
    </div>
  )
}
