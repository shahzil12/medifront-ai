import React, { useState } from 'react'
import { Eye, EyeOff, ShieldCheck, ToggleLeft, ToggleRight, UserPlus, X } from 'lucide-react'
import { getDoctorPhoto, handleDoctorPhotoError } from '../../utils/format'
import type { AdminDoctorItem, AdminStaffItem } from '../../types'
import { SelectMenu } from '../SelectMenu'
import { StatusBadge } from '../StatusBadge'

interface DoctorsTabProps {
  doctors: AdminDoctorItem[]
  staffList: AdminStaffItem[]
  showAddDoctor: boolean
  onToggleShowAddDoctor: () => void
  newDoctorForm: {
    full_name: string
    email: string
    password: string
    specialty: string
    pmc_license: string
    phone: string
    gender: string
    is_verified: boolean
  }
  onNewDoctorFormChange: (next: {
    full_name: string
    email: string
    password: string
    specialty: string
    pmc_license: string
    phone: string
    gender: string
    is_verified: boolean
  }) => void
  creatingDoctor: boolean
  onCreateDoctor: (e: React.FormEvent) => void
  showAddStaff: boolean
  onToggleShowAddStaff: () => void
  newStaffForm: {
    full_name: string
    email: string
    password: string
    phone: string
    gender: string
  }
  onNewStaffFormChange: (next: {
    full_name: string
    email: string
    password: string
    phone: string
    gender: string
  }) => void
  creatingStaff: boolean
  onCreateStaff: (e: React.FormEvent) => void
  togglingId: string | null
  onVerifyDoctor: (doctorId: number) => void
  onToggleActive: (userId: number) => void
}

const DOCTOR_SPECIALTY_OPTIONS = [
  'Cardiology & General Medicine',
  'Dermatology',
  'Pediatrics',
  'Orthopedics',
  'Neurology',
  'Radiology',
  'Gynecology & Obstetrics',
  'ENT (Otolaryngology)',
  'Psychiatry',
  'Ophthalmology',
]

export const DoctorsTab: React.FC<DoctorsTabProps> = ({
  doctors,
  staffList,
  showAddDoctor,
  onToggleShowAddDoctor,
  newDoctorForm,
  onNewDoctorFormChange,
  creatingDoctor,
  onCreateDoctor,
  showAddStaff,
  onToggleShowAddStaff,
  newStaffForm,
  onNewStaffFormChange,
  creatingStaff,
  onCreateStaff,
  togglingId,
  onVerifyDoctor,
  onToggleActive,
}) => {
  const [showDoctorPassword, setShowDoctorPassword] = useState(false)
  const [showStaffPassword, setShowStaffPassword] = useState(false)

  return (
    <div className="space-y-6">
      {/* Physicians Table */}
      <div className="overflow-hidden rounded-[10px] border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Physician directory
            </h2>
            <p className="text-xs text-muted">
              {doctors.length} registered physicians · verify PMC credentials and
              manage active access
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleShowAddDoctor}
            className={
              showAddDoctor
                ? 'btn-danger-hover !px-3 !py-1.5 text-xs'
                : 'btn-primary !px-3 !py-1.5 text-xs'
            }
          >
            {showAddDoctor ? (
              <>
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                Cancel
              </>
            ) : (
              <>
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                Add physician
              </>
            )}
          </button>
        </div>

        {showAddDoctor && (
          <form
            onSubmit={onCreateDoctor}
            className="animate-notice-in space-y-4 border-b border-line bg-tint-soft p-5"
          >
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Add new clinic physician
              </h3>
              <p className="text-xs text-muted">
                Verified physicians are displayed on the clinic landing page and
                booking list.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="clinical-label">
                  Full name <span className="text-status-danger">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newDoctorForm.full_name}
                  onChange={(e) =>
                    onNewDoctorFormChange({
                      ...newDoctorForm,
                      full_name: e.target.value,
                    })
                  }
                  placeholder="Dr. Ahmed Raza"
                  className="clinical-input"
                />
              </div>
              <div>
                <label className="clinical-label">
                  Email <span className="text-status-danger">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={newDoctorForm.email}
                  onChange={(e) =>
                    onNewDoctorFormChange({
                      ...newDoctorForm,
                      email: e.target.value,
                    })
                  }
                  placeholder="dr.ahmed@medifront.ai"
                  className="clinical-input"
                />
              </div>
              <div>
                <label className="clinical-label">
                  Initial password <span className="text-status-danger">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showDoctorPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newDoctorForm.password}
                    onChange={(e) =>
                      onNewDoctorFormChange({
                        ...newDoctorForm,
                        password: e.target.value,
                      })
                    }
                    placeholder="8+ chars, A-z, 0-9, symbol"
                    className="clinical-input pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDoctorPassword((prev) => !prev)}
                    aria-label={showDoctorPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted transition-colors hover:text-ink"
                  >
                    {showDoctorPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={1.5} />
                    )}
                  </button>
                </div>
              </div>
              <div>
                <label className="clinical-label">
                  Specialty <span className="text-status-danger">*</span>
                </label>
                <SelectMenu
                  required
                  value={newDoctorForm.specialty}
                  onChange={(e) =>
                    onNewDoctorFormChange({
                      ...newDoctorForm,
                      specialty: e.target.value,
                    })
                  }
                  className="clinical-input"
                >
                  <option value="">Select specialty</option>
                  {DOCTOR_SPECIALTY_OPTIONS.map((spec) => (
                    <option key={spec} value={spec}>
                      {spec}
                    </option>
                  ))}
                </SelectMenu>
              </div>
              <div>
                <label className="clinical-label">
                  PMC license <span className="text-status-danger">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newDoctorForm.pmc_license}
                  onChange={(e) =>
                    onNewDoctorFormChange({
                      ...newDoctorForm,
                      pmc_license: e.target.value,
                    })
                  }
                  placeholder="PMC-91024-P"
                  className="clinical-input font-mono"
                />
              </div>
              <div>
                <label className="clinical-label">Phone</label>
                <input
                  type="tel"
                  value={newDoctorForm.phone}
                  onChange={(e) =>
                    onNewDoctorFormChange({
                      ...newDoctorForm,
                      phone: e.target.value,
                    })
                  }
                  placeholder="+92 300 0000000"
                  className="clinical-input"
                />
              </div>
              <div>
                <label className="clinical-label">
                  Gender <span className="text-status-danger">*</span>
                </label>
                <SelectMenu
                  required
                  value={newDoctorForm.gender}
                  onChange={(e) =>
                    onNewDoctorFormChange({
                      ...newDoctorForm,
                      gender: e.target.value,
                    })
                  }
                  className="clinical-input"
                >
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </SelectMenu>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={newDoctorForm.is_verified}
                  onChange={(e) =>
                    onNewDoctorFormChange({
                      ...newDoctorForm,
                      is_verified: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded border-line text-brand focus:ring-accent"
                />
                Verify PMC license immediately (show on landing page)
              </label>
              <button
                type="submit"
                disabled={creatingDoctor}
                className="btn-primary !px-4 !py-2 text-xs"
              >
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                {creatingDoctor ? 'Adding physician...' : 'Save physician'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface text-[11px] font-medium uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-5 py-3">
                  Physician
                </th>
                <th scope="col" className="px-5 py-3">
                  Specialty
                </th>
                <th scope="col" className="px-5 py-3">
                  PMC license
                </th>
                <th scope="col" className="px-5 py-3">
                  Verification
                </th>
                <th scope="col" className="px-5 py-3 text-right">
                  Active
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {doctors.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-8 text-center text-xs text-muted"
                  >
                    No physicians registered in the directory.
                  </td>
                </tr>
              ) : (
                doctors.map((doc, idx) => (
                  <tr
                    key={doc.doctor_id}
                    className={`transition-colors duration-150 hover:bg-tint ${
                      idx < 10 ? 'animate-row-in' : ''
                    }`}
                    style={
                      idx < 10
                        ? ({ '--row-delay': `${idx * 20}ms` } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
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
                          className="h-9 w-9 shrink-0 rounded-full border border-line object-cover object-top"
                        />
                        <div>
                          <div className="font-medium text-ink">
                            {doc.full_name}
                          </div>
                          <div className="text-xs text-muted">{doc.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-ink">
                      {doc.specialty}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-muted">
                      {doc.pmc_license}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          label={doc.is_verified ? 'Verified' : 'Unverified'}
                          variant={doc.is_verified ? 'emerald' : 'amber'}
                        />
                        <button
                          type="button"
                          disabled={togglingId === `verify-${doc.doctor_id}`}
                          onClick={() => onVerifyDoctor(doc.doctor_id)}
                          aria-label={
                            doc.is_verified
                              ? `Revoke verification for ${doc.full_name}`
                              : `Verify PMC license for ${doc.full_name}`
                          }
                          className="text-xs font-medium text-brand hover:underline decoration-accent underline-offset-4 disabled:opacity-50"
                        >
                          <ShieldCheck className="mr-0.5 inline h-3.5 w-3.5" strokeWidth={1.5} />
                          {doc.is_verified ? 'Revoke' : 'Verify'}
                        </button>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        disabled={togglingId === `active-${doc.user_id}`}
                        onClick={() => onToggleActive(doc.user_id)}
                        aria-pressed={doc.is_active}
                        aria-label={`${doc.is_active ? 'Deactivate' : 'Activate'} ${doc.full_name}`}
                        className="inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-brand hover:text-brand disabled:opacity-50"
                      >
                        {doc.is_active ? (
                          <>
                            <ToggleRight className="h-4 w-4 text-brand" strokeWidth={1.5} />
                            Active
                          </>
                        ) : (
                          <>
                            <ToggleLeft className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
                            Inactive
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Medical Staff Directory */}
      <div className="overflow-hidden rounded-[10px] border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Medical staff directory
            </h2>
            <p className="text-xs text-muted">
              {staffList.length} staff accounts · vitals intake, callbacks &amp;
              knowledge operations
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleShowAddStaff}
            className={
              showAddStaff
                ? 'btn-danger-hover !px-3 !py-1.5 text-xs'
                : 'btn-primary !px-3 !py-1.5 text-xs'
            }
          >
            {showAddStaff ? (
              <>
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                Cancel
              </>
            ) : (
              <>
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                Add medical staff
              </>
            )}
          </button>
        </div>

        {showAddStaff && (
          <form
            onSubmit={onCreateStaff}
            className="animate-notice-in space-y-4 border-b border-line bg-tint-soft p-5"
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="clinical-label">
                  Full name <span className="text-status-danger">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newStaffForm.full_name}
                  onChange={(e) =>
                    onNewStaffFormChange({
                      ...newStaffForm,
                      full_name: e.target.value,
                    })
                  }
                  placeholder="Ayesha Khan"
                  className="clinical-input"
                />
              </div>
              <div>
                <label className="clinical-label">
                  Email <span className="text-status-danger">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={newStaffForm.email}
                  onChange={(e) =>
                    onNewStaffFormChange({
                      ...newStaffForm,
                      email: e.target.value,
                    })
                  }
                  placeholder="staff@medifront.ai"
                  className="clinical-input"
                />
              </div>
              <div>
                <label className="clinical-label">
                  Initial password <span className="text-status-danger">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showStaffPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newStaffForm.password}
                    onChange={(e) =>
                      onNewStaffFormChange({
                        ...newStaffForm,
                        password: e.target.value,
                      })
                    }
                    placeholder="8+ chars, A-z, 0-9, symbol"
                    className="clinical-input pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPassword((prev) => !prev)}
                    aria-label={showStaffPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted transition-colors hover:text-ink"
                  >
                    {showStaffPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={1.5} />
                    )}
                  </button>
                </div>
              </div>
              <div>
                <label className="clinical-label">Phone</label>
                <input
                  type="tel"
                  value={newStaffForm.phone}
                  onChange={(e) =>
                    onNewStaffFormChange({
                      ...newStaffForm,
                      phone: e.target.value,
                    })
                  }
                  placeholder="+92 300 0000000"
                  className="clinical-input"
                />
              </div>
              <div>
                <label className="clinical-label">Gender</label>
                <SelectMenu
                  value={newStaffForm.gender}
                  onChange={(e) =>
                    onNewStaffFormChange({
                      ...newStaffForm,
                      gender: e.target.value,
                    })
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
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={creatingStaff}
                className="btn-primary !px-4 !py-2 text-xs"
              >
                <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                {creatingStaff ? 'Adding staff...' : 'Save medical staff'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface text-[11px] font-medium uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-5 py-3">
                  Staff member
                </th>
                <th scope="col" className="px-5 py-3">
                  Phone
                </th>
                <th scope="col" className="px-5 py-3">
                  Gender
                </th>
                <th scope="col" className="px-5 py-3">
                  Account
                </th>
                <th scope="col" className="px-5 py-3 text-right">
                  Active
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {staffList.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-8 text-center text-xs text-muted"
                  >
                    No medical staff accounts created yet.
                  </td>
                </tr>
              ) : (
                staffList.map((st, idx) => (
                  <tr
                    key={st.user_id}
                    className={`transition-colors duration-150 hover:bg-tint ${
                      idx < 10 ? 'animate-row-in' : ''
                    }`}
                    style={
                      idx < 10
                        ? ({ '--row-delay': `${idx * 20}ms` } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-ink">{st.full_name}</div>
                      <div className="text-xs text-muted">{st.email}</div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-muted">
                      {st.phone || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-muted">
                      {st.gender || '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge
                        label={st.is_active ? 'Active' : 'Inactive'}
                        variant={st.is_active ? 'emerald' : 'slate'}
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        disabled={togglingId === `active-${st.user_id}`}
                        onClick={() => onToggleActive(st.user_id)}
                        aria-pressed={st.is_active}
                        aria-label={`${st.is_active ? 'Deactivate' : 'Activate'} ${st.full_name}`}
                        className="inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-brand hover:text-brand disabled:opacity-50"
                      >
                        {st.is_active ? (
                          <>
                            <ToggleRight className="h-4 w-4 text-brand" strokeWidth={1.5} />
                            Active
                          </>
                        ) : (
                          <>
                            <ToggleLeft className="h-4 w-4 text-muted-icon" strokeWidth={1.5} />
                            Inactive
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
