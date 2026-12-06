import React, { useEffect, useMemo, useState } from 'react'
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Save,
  Upload,
  User as UserIcon,
  XCircle,
} from 'lucide-react'
import {
  TOKEN_STORAGE_KEY,
  authApi,
  extractErrorMessage,
  saveAuthSession,
} from '../api/client'
import { StatusBadge } from './StatusBadge'
import type { User } from '../types'
import { getDoctorPhoto } from '../utils/format'

interface MyProfilePanelProps {
  user: User
  mrn?: string
  onProfileUpdated?: (updated: User) => void
}

export const MyProfilePanel: React.FC<MyProfilePanelProps> = ({
  user,
  mrn,
  onProfileUpdated,
}) => {
  const [profileUser, setProfileUser] = useState<User>(user)
  const [form, setForm] = useState({
    full_name: user.full_name || '',
    phone: user.phone || '',
    gender: user.gender || '',
    blood_group: user.blood_group || '',
    allergies: user.allergies || '',
    specialty: user.specialty || '',
    pmc_license: user.pmc_license || '',
  })
  const [savingProfile, setSavingProfile] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [showCurrentPw, setShowCurrentPw] = useState(false)
  const [showNewPw, setShowNewPw] = useState(false)
  const [showConfirmPw, setShowConfirmPw] = useState(false)
  const [pwHovered, setPwHovered] = useState(false)
  const [pwFocused, setPwFocused] = useState(false)
  const [savingPw, setSavingPw] = useState(false)
  const [pwFeedback, setPwFeedback] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

  useEffect(() => {
    let active = true
    authApi
      .getProfile()
      .then((me) => {
        if (!active) return
        setProfileUser(me)
        setForm({
          full_name: me.full_name || '',
          phone: me.phone || '',
          gender: me.gender || '',
          blood_group: me.blood_group || '',
          allergies: me.allergies || '',
          specialty: me.specialty || '',
          pmc_license: me.pmc_license || '',
        })
      })
      .catch(() => {
        // Retain current props if profile refresh fails
      })
    return () => {
      active = false
    }
  }, [])

  const passwordRules = useMemo(
    () => [
      { id: 'len', label: 'At least 8 characters', met: newPassword.length >= 8 },
      { id: 'upper', label: 'At least 1 uppercase letter (A-Z)', met: /[A-Z]/.test(newPassword) },
      { id: 'lower', label: 'At least 1 lowercase letter (a-z)', met: /[a-z]/.test(newPassword) },
      { id: 'num', label: 'At least 1 number (0-9)', met: /[0-9]/.test(newPassword) },
      { id: 'special', label: 'At least 1 special symbol (!@#$...)', met: /[^A-Za-z0-9]/.test(newPassword) },
    ],
    [newPassword]
  )
  const allPasswordRulesMet = passwordRules.every((r) => r.met)
  const showRules = pwHovered || pwFocused

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadingAvatar(true)
    setProfileFeedback(null)
    try {
      const updated = await authApi.uploadAvatar(file)
      setProfileUser(updated)
      const token = localStorage.getItem(TOKEN_STORAGE_KEY)
      if (token) {
        saveAuthSession(token, updated)
      }
      onProfileUpdated?.(updated)
      setProfileFeedback({
        type: 'success',
        message: 'Profile picture updated successfully.',
      })
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'Failed to upload profile photo.'),
      })
    } finally {
      setUploadingAvatar(false)
      e.target.value = ''
    }
  }

  const handleSelectPresetAvatar = async (presetUrl: string) => {
    setUploadingAvatar(true)
    setProfileFeedback(null)
    try {
      const updated = await authApi.updateProfile({ avatar_url: presetUrl })
      setProfileUser(updated)
      const token = localStorage.getItem(TOKEN_STORAGE_KEY)
      if (token) {
        saveAuthSession(token, updated)
      }
      onProfileUpdated?.(updated)
      setProfileFeedback({
        type: 'success',
        message: 'Profile picture updated.',
      })
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'Failed to update profile picture.'),
      })
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProfile(true)
    setProfileFeedback(null)
    try {
      const updated = await authApi.updateProfile({
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        gender: form.gender,
        ...(profileUser.role === 'patient'
          ? {
              blood_group: form.blood_group,
              allergies: form.allergies.trim(),
            }
          : {}),
        ...(profileUser.role === 'doctor'
          ? {
              specialty: form.specialty.trim(),
              pmc_license: form.pmc_license.trim(),
            }
          : {}),
      })
      setProfileUser(updated)
      const token = localStorage.getItem(TOKEN_STORAGE_KEY)
      if (token) {
        saveAuthSession(token, updated)
      }
      onProfileUpdated?.(updated)
      setProfileFeedback({
        type: 'success',
        message: 'Personal profile details updated successfully.',
      })
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'Unable to update profile details.'),
      })
    } finally {
      setSavingProfile(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setPwFeedback(null)
    if (!allPasswordRulesMet) {
      setPwFocused(true)
      setPwFeedback({
        type: 'error',
        message:
          'New password must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, 1 number (0-9), and 1 special symbol.',
      })
      return
    }
    if (newPassword !== confirmNewPassword) {
      setPwFeedback({
        type: 'error',
        message: 'New password and confirmation do not match.',
      })
      return
    }
    setSavingPw(true)
    try {
      const res = await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmNewPassword('')
      setPwFeedback({
        type: 'success',
        message: res.message || 'Password updated successfully.',
      })
    } catch (err) {
      setPwFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'Failed to change password.'),
      })
    } finally {
      setSavingPw(false)
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Personal Details Form */}
      <div className="clinical-card p-6 lg:col-span-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-3">
            {profileUser.role === 'doctor' ? (
              <img
                src={getDoctorPhoto(profileUser.doctor_id, {
                  avatarUrl: profileUser.avatar_url,
                  gender: form.gender || profileUser.gender,
                  fullName: form.full_name || profileUser.full_name,
                })}
                alt={profileUser.full_name}
                className="h-14 w-14 shrink-0 rounded-xl border border-[#CBD8D1] object-cover object-top"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#CBD8D1] bg-[#F2F6F4] text-[#0F3D2E]">
                <UserIcon className="h-5 w-5" />
              </div>
            )}
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Personal Details
              </h2>
              <p className="text-xs text-slate-500">
                Keep your contact and clinical account details up to date
              </p>
            </div>
          </div>
          {profileUser.role === 'patient' && (mrn || profileUser.mrn) && (
            <StatusBadge
              label={`MRN: ${mrn || profileUser.mrn}`}
              variant="emerald"
            />
          )}
          {profileUser.role !== 'patient' && (
            <StatusBadge
              label={profileUser.role.toUpperCase()}
              variant="slate"
            />
          )}
        </div>

        {profileFeedback && (
          <div
            className={`animate-notice-in flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm ${
              profileFeedback.type === 'success'
                ? 'border-[#CBD8D1] bg-[#F2F6F4] text-[#0F3D2E]'
                : 'border-[#EBD2D5] bg-[#FDF4F4] text-[#8B2635]'
            }`}
          >
            {profileFeedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{profileFeedback.message}</span>
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-4">
          {profileUser.role === 'doctor' && (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F8F7] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <Camera className="h-4 w-4 text-[#0F3D2E]" />
                  <span>Doctor Profile Photo (Shown on Landing Page &amp; Portals)</span>
                </div>
                <label className="btn-secondary !px-3 !py-1.5 text-xs cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingAvatar ? 'Uploading...' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/*"
                    disabled={uploadingAvatar}
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[11px] font-medium text-slate-500">
                  Or choose clinic portrait:
                </span>
                {[
                  { url: '/images/doctor-2.jpg', label: 'Male Doctor' },
                  { url: '/images/doctor-1.jpg', label: 'Female Doctor 1' },
                  { url: '/images/doctor-3.jpg', label: 'Female Doctor 2' },
                ].map((preset) => {
                  const activePhoto = getDoctorPhoto(profileUser.doctor_id, {
                    avatarUrl: profileUser.avatar_url,
                    gender: form.gender || profileUser.gender,
                    fullName: form.full_name || profileUser.full_name,
                  })
                  const isSelected = activePhoto === preset.url
                  return (
                    <button
                      key={preset.url}
                      type="button"
                      disabled={uploadingAvatar}
                      onClick={() => handleSelectPresetAvatar(preset.url)}
                      className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        isSelected
                          ? 'border-[#0F3D2E] bg-[#F2F6F4] text-[#0F3D2E]'
                          : 'border-[#E2E8F0] bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <img
                        src={preset.url}
                        alt={preset.label}
                        className="h-6 w-6 rounded object-cover object-top"
                      />
                      <span>{preset.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Full Name <span className="font-bold text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="clinical-input"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Email Address
              </label>
              <input
                type="email"
                disabled
                value={profileUser.email}
                className="clinical-input cursor-not-allowed bg-slate-50 text-slate-500"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Phone Number
              </label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+92 300 1234567"
                className="clinical-input"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Gender
              </label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="clinical-input"
              >
                <option value="">Select gender</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          {profileUser.role === 'patient' && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Blood Group
                  </label>
                  <select
                    value={form.blood_group}
                    onChange={(e) =>
                      setForm({ ...form, blood_group: e.target.value })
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

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Known Allergies
                  </label>
                  <input
                    type="text"
                    value={form.allergies}
                    onChange={(e) =>
                      setForm({ ...form, allergies: e.target.value })
                    }
                    placeholder="e.g., Penicillin (or None)"
                    className="clinical-input"
                  />
                </div>
              </div>
            </>
          )}

          {profileUser.role === 'doctor' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Specialty <span className="font-bold text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.specialty}
                  onChange={(e) =>
                    setForm({ ...form, specialty: e.target.value })
                  }
                  placeholder="e.g., Cardiology"
                  className="clinical-input"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  PMC License <span className="font-bold text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.pmc_license}
                  onChange={(e) =>
                    setForm({ ...form, pmc_license: e.target.value })
                  }
                  placeholder="e.g., PMC-88421-P"
                  className="clinical-input font-mono"
                />
              </div>
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="btn-primary"
            >
              <Save className="h-4 w-4" />
              {savingProfile ? 'Saving Changes...' : 'Save Personal Details'}
            </button>
          </div>
        </form>
      </div>

      {/* Change Password Card */}
      <div className="clinical-card p-6 lg:col-span-5 space-y-5">
        <div className="flex items-center gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F7F8F7] text-slate-700">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Change Password
            </h2>
            <p className="text-xs text-slate-500">
              Update your account security password
            </p>
          </div>
        </div>

        {pwFeedback && (
          <div
            className={`animate-notice-in flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm ${
              pwFeedback.type === 'success'
                ? 'border-[#CBD8D1] bg-[#F2F6F4] text-[#0F3D2E]'
                : 'border-[#EBD2D5] bg-[#FDF4F4] text-[#8B2635]'
            }`}
          >
            {pwFeedback.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{pwFeedback.message}</span>
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Current Password <span className="font-bold text-rose-600">*</span>
            </label>
            <div className="relative">
              <input
                type={showCurrentPw ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="clinical-input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={showCurrentPw ? 'Hide password' : 'Show password'}
              >
                {showCurrentPw ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div
            onMouseEnter={() => setPwHovered(true)}
            onMouseLeave={() => setPwHovered(false)}
          >
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              New Password <span className="font-bold text-rose-600">*</span>
            </label>
            <div className="relative">
              <input
                type={showNewPw ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onFocus={() => setPwFocused(true)}
                onBlur={() => setPwFocused(false)}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 strong characters"
                className="clinical-input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowNewPw((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={showNewPw ? 'Hide password' : 'Show password'}
              >
                {showNewPw ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {showRules && (
              <div className="animate-notice-in mt-2 rounded-lg border border-[#E2E8F0] bg-[#F7F8F7] p-3">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                  Password Requirements
                </p>
                <ul className="space-y-1 text-xs">
                  {passwordRules.map((rule) => (
                    <li
                      key={rule.id}
                      className={`flex items-center gap-1.5 ${
                        rule.met ? 'font-medium text-[#0F3D2E]' : 'text-slate-600'
                      }`}
                    >
                      {rule.met ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#0F3D2E]" />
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
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Confirm New Password <span className="font-bold text-rose-600">*</span>
            </label>
            <div className="relative">
              <input
                type={showConfirmPw ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="clinical-input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPw((p) => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label={showConfirmPw ? 'Hide password' : 'Show password'}
              >
                {showConfirmPw ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {confirmNewPassword.length > 0 && (
              <p
                className={`mt-1.5 text-xs font-medium ${
                  confirmNewPassword === newPassword
                    ? 'text-[#0F3D2E]'
                    : 'text-[#8B2635]'
                }`}
              >
                {confirmNewPassword === newPassword
                  ? 'Passwords match.'
                  : 'Passwords do not match.'}
              </p>
            )}
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingPw}
              className="btn-secondary w-full"
            >
              <Lock className="h-4 w-4" />
              {savingPw ? 'Updating Password...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
