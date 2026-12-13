import React, { useMemo } from 'react'
import { CalendarClock, Coffee, Pencil, Plus, Trash2 } from 'lucide-react'
import type { WorkingHourRule } from '../../types'
import { SelectMenu } from '../SelectMenu'

const DAYS = [
  { key: 0, short: 'Mon', full: 'Monday' },
  { key: 1, short: 'Tue', full: 'Tuesday' },
  { key: 2, short: 'Wed', full: 'Wednesday' },
  { key: 3, short: 'Thu', full: 'Thursday' },
  { key: 4, short: 'Fri', full: 'Friday' },
  { key: 5, short: 'Sat', full: 'Saturday' },
  { key: 6, short: 'Sun', full: 'Sunday' },
]

export interface TimetableDayDraft {
  day: number
  enabled: boolean
  start_time: string
  end_time: string
  slot_minutes: number
  existingId: number | null
}

function toMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number)
  return (Number.isNaN(h) ? 0 : h) * 60 + (Number.isNaN(m) ? 0 : m)
}

export function formatTime12hShort(hhmm: string): string {
  const [hStr, mStr] = (hhmm || '00:00').split(':')
  const h = Number(hStr)
  const m = Number(mStr)
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm
  const period = h >= 12 ? 'PM' : 'AM'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`
}

const LUNCH_START_MIN = 13 * 60 // 1:00 PM
const LUNCH_END_MIN = 14 * 60   // 2:00 PM

export function countDaySlots(start: string, end: string, slotMins: number): number {
  const startMin = toMinutes(start)
  const endMin = toMinutes(end)
  if (endMin <= startMin || slotMins <= 0) return 0
  let count = 0
  for (let cursor = startMin; cursor + slotMins <= endMin; cursor += slotMins) {
    const overlapsLunch = cursor < LUNCH_END_MIN && cursor + slotMins > LUNCH_START_MIN
    if (!overlapsLunch) count += 1
  }
  return count
}

interface WeeklySlotTimetableProps {
  workingHours: WorkingHourRule[]
  deletingWhId: number | null
  onOpenTimetableEditor: (focusDay?: number) => void
  onEditSingleRule: (wh: WorkingHourRule) => void
  onDeleteRule: (wh: WorkingHourRule) => void
}

export const WeeklySlotTimetable: React.FC<WeeklySlotTimetableProps> = ({
  workingHours,
  deletingWhId,
  onOpenTimetableEditor,
  onEditSingleRule,
  onDeleteRule,
}) => {
  const { startHour, endHour, totalSlots, activeDayCount } = useMemo(() => {
    let minH = 8
    let maxH = 20
    let slots = 0
    const activeDays = new Set<number>()

    for (const wh of workingHours) {
      activeDays.add(wh.weekday)
      slots += countDaySlots(wh.start_time, wh.end_time, wh.slot_minutes || 30)
      const sH = Math.floor(toMinutes(wh.start_time) / 60)
      const eH = Math.ceil(toMinutes(wh.end_time) / 60)
      if (sH < minH) minH = Math.max(0, sH)
      if (eH > maxH) maxH = Math.min(24, eH)
    }

    return {
      startHour: minH,
      endHour: Math.max(minH + 4, maxH),
      totalSlots: slots,
      activeDayCount: activeDays.size,
    }
  }, [workingHours])

  const hourPx = 52
  const totalHours = endHour - startHour
  const gridHeight = totalHours * hourPx

  const hoursList = useMemo(
    () => Array.from({ length: totalHours }, (_, i) => startHour + i),
    [startHour, totalHours]
  )

  return (
    <div className="clinical-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-6 py-4">
        <div>
          <h2 className="text-base font-semibold tracking-[-0.02em] text-brand">
            Weekly Consultation Timetable
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {workingHours.length === 0
              ? 'No consultation shifts configured yet. Set your weekly timetable to open patient booking.'
              : `${activeDayCount} active day(s) · ${totalSlots} bookable slots/week · Fixed lunch break 1:00 PM – 2:00 PM`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenTimetableEditor()}
          className="btn-primary !px-3.5 !py-2 text-xs"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          {workingHours.length === 0 ? 'Setup Weekly Timetable' : 'Edit Timetable Schedule'}
        </button>
      </div>

      {workingHours.length === 0 ? (
        <div className="p-10 text-center">
          <CalendarClock className="mx-auto h-7 w-7 text-muted-icon" strokeWidth={1.5} />
          <h3 className="mt-3 text-sm font-semibold text-ink">
            No Consultation Slots Configured Yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted">
            Configure your weekly consultation timetable so patients can view and book open time slots.
          </p>
          <button
            type="button"
            onClick={() => onOpenTimetableEditor()}
            className="btn-primary mt-4 text-xs"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            Setup Weekly Timetable
          </button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <div className="min-w-[780px]">
              {/* Day Column Headers */}
              <div className="grid grid-cols-[76px_repeat(7,1fr)] border-b border-line bg-tint-soft">
                <div className="px-3 py-3 text-[11px] font-medium uppercase tracking-wider text-muted">
                  Time
                </div>
                <div className="col-span-7 grid grid-cols-7 divide-x divide-line">
                  {DAYS.map((day) => {
                    const dayRules = workingHours.filter((w) => w.weekday === day.key)
                    const daySlots = dayRules.reduce(
                      (sum, r) =>
                        sum + countDaySlots(r.start_time, r.end_time, r.slot_minutes || 30),
                      0
                    )
                    return (
                      <div key={day.key} className="px-3 py-2.5 text-center">
                        <div
                          className={`text-xs font-semibold ${
                            dayRules.length > 0 ? 'text-brand' : 'text-muted-icon'
                          }`}
                        >
                          {day.short}
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted tabular-nums">
                          {dayRules.length > 0 ? `${daySlots} slots` : 'Off'}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Hourly Labels + 7 Day Columns */}
              <div className="grid grid-cols-[76px_repeat(7,1fr)]">
                <div className="divide-y divide-line border-r border-line bg-surface">
                  {hoursList.map((h) => {
                    const period = h >= 12 ? 'PM' : 'AM'
                    const h12 = h % 12 === 0 ? 12 : h % 12
                    const isLunchHour = h === 13
                    return (
                      <div
                        key={h}
                        style={{ height: `${hourPx}px` }}
                        className={`flex flex-col items-end justify-center px-2.5 text-[11px] tabular-nums ${
                          isLunchHour
                            ? 'bg-status-warning-bg/85 font-semibold text-status-warning'
                            : 'justify-start pt-1.5 text-muted'
                        }`}
                      >
                        <span>{h12}:00 {period}</span>
                        {isLunchHour && (
                          <span className="text-[9px] font-bold uppercase tracking-wider text-status-warning">
                            Lunch
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>

                <div className="relative col-span-7 grid grid-cols-7 divide-x divide-line">
                  {/* Prominent 1:00 PM – 2:00 PM Lunch Break Banner (in grid body, never overlaps split shifts) */}
                  {startHour <= 13 && endHour >= 14 && (
                    <div
                      aria-label="Lunch Break 1:00 PM to 2:00 PM"
                      style={{
                        top: `${(13 - startHour) * hourPx}px`,
                        height: `${hourPx}px`,
                      }}
                      className="pointer-events-none absolute inset-x-0 z-10 flex items-center justify-center border-y border-status-warning-border/80 bg-status-warning-bg/65"
                    >
                      <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-status-warning-border bg-surface px-3 py-1 text-[11px] font-semibold text-status-warning">
                        <Coffee className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Lunch Break &middot; 1:00 PM &ndash; 2:00 PM
                      </span>
                    </div>
                  )}

                  {DAYS.map((day) => {
                    const dayRules = workingHours.filter((w) => w.weekday === day.key)
                    return (
                      <div
                        key={day.key}
                        style={{ height: `${gridHeight}px` }}
                        className={`relative ${
                          dayRules.length > 0 ? 'bg-surface' : 'bg-tint-soft/60'
                        }`}
                      >
                        {hoursList.map((h) => (
                          <div
                            key={h}
                            style={{ height: `${hourPx}px` }}
                            className="border-b border-line/60"
                          />
                        ))}

                        {dayRules.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => onOpenTimetableEditor(day.key)}
                            className="absolute inset-x-2 top-[62%] -translate-y-1/2 rounded-[6px] border border-dashed border-line bg-surface/80 py-2 text-[11px] font-medium text-muted transition-colors duration-150 hover:border-brand hover:bg-tint hover:text-brand"
                          >
                            + Enable {day.short}
                          </button>
                        ) : (
                          dayRules.flatMap((wh) => {
                            const rawStart = Math.max(startHour * 60, toMinutes(wh.start_time))
                            const rawEnd = Math.min(endHour * 60, toMinutes(wh.end_time))
                            const mins = wh.slot_minutes || 30
                            const isDeleting = deletingWhId === wh.id

                            const segments: Array<{
                              segKey: string
                              segStart: number
                              segEnd: number
                              showControls: boolean
                            }> =
                              rawStart < LUNCH_START_MIN && rawEnd > LUNCH_END_MIN
                                ? [
                                    {
                                      segKey: `${wh.id}-am`,
                                      segStart: rawStart,
                                      segEnd: LUNCH_START_MIN,
                                      showControls: true,
                                    },
                                    {
                                      segKey: `${wh.id}-pm`,
                                      segStart: LUNCH_END_MIN,
                                      segEnd: rawEnd,
                                      showControls: false,
                                    },
                                  ]
                                : [
                                    {
                                      segKey: `${wh.id}-single`,
                                      segStart: rawStart,
                                      segEnd: rawEnd,
                                      showControls: true,
                                    },
                                  ]

                            return segments.map((seg) => {
                              const topPx = ((seg.segStart - startHour * 60) / 60) * hourPx + 2
                              const heightPx = Math.max(
                                46,
                                ((seg.segEnd - seg.segStart) / 60) * hourPx - 4
                              )
                              const segStartStr = `${String(Math.floor(seg.segStart / 60)).padStart(2, '0')}:${String(seg.segStart % 60).padStart(2, '0')}`
                              const segEndStr = `${String(Math.floor(seg.segEnd / 60)).padStart(2, '0')}:${String(seg.segEnd % 60).padStart(2, '0')}`
                              const segSlots = countDaySlots(segStartStr, segEndStr, mins)
                              const isCompact = heightPx < 76

                              return (
                                <div
                                  key={seg.segKey}
                                  style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                                  className={`group absolute inset-x-1.5 z-10 flex flex-col justify-between overflow-hidden rounded-[8px] border border-accent bg-tint transition-colors duration-150 hover:border-brand ${
                                    isCompact ? 'px-2 py-1' : 'p-2.5'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="rounded-[4px] bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-surface">
                                      {mins}m
                                    </span>
                                    {isCompact && !seg.showControls ? (
                                      <span className="text-[10px] font-semibold text-brand tabular-nums">
                                        {segSlots} slots
                                      </span>
                                    ) : null}
                                    {seg.showControls && (
                                      <div className="flex items-center gap-0.5">
                                        <button
                                          type="button"
                                          onClick={() => onEditSingleRule(wh)}
                                          aria-label={`Edit ${day.full} shift`}
                                          title="Edit shift"
                                          className="rounded-[4px] p-1 text-brand transition-colors hover:bg-surface"
                                        >
                                          <Pencil className="h-3 w-3" strokeWidth={1.5} />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isDeleting}
                                          onClick={() => onDeleteRule(wh)}
                                          aria-label={`Remove ${day.full} shift`}
                                          title="Remove shift"
                                          className="rounded-[4px] p-1 text-muted transition-colors hover:bg-status-danger hover:text-surface disabled:opacity-50"
                                        >
                                          <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {isCompact ? (
                                    <div className="flex items-center justify-between gap-1 text-[10.5px] font-semibold leading-tight text-ink">
                                      <span className="truncate">
                                        {formatTime12hShort(segStartStr)} – {formatTime12hShort(segEndStr)}
                                      </span>
                                      {seg.showControls && (
                                        <span className="shrink-0 text-[10px] font-semibold text-brand tabular-nums">
                                          {segSlots}s
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <>
                                      <div>
                                        <div className="mt-1 text-[11px] font-semibold leading-tight text-ink">
                                          {formatTime12hShort(segStartStr)}
                                        </div>
                                        <div className="text-[11px] leading-tight text-muted">
                                          to {formatTime12hShort(segEndStr)}
                                        </div>
                                      </div>
                                      <div className="text-[10px] font-semibold text-brand tabular-nums">
                                        {segSlots} slots
                                      </div>
                                    </>
                                  )}
                                </div>
                              )
                            })
                          })
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-tint-soft px-6 py-3 text-xs text-muted">
            <span>
              Click the pencil on any block to edit a single shift, or use{' '}
              <strong className="font-medium text-ink">Edit Timetable Schedule</strong>{' '}
              to configure the full week at once.
            </span>
            <span className="font-medium text-brand tabular-nums">
              {totalSlots} weekly slots total
            </span>
          </div>
        </>
      )}
    </div>
  )
}

interface TimetableSetupModalProps {
  open: boolean
  drafts: TimetableDayDraft[]
  saving: boolean
  onClose: () => void
  onChangeDrafts: React.Dispatch<React.SetStateAction<TimetableDayDraft[]>>
  onSave: (e: React.FormEvent) => void
}

export const TimetableSetupModal: React.FC<TimetableSetupModalProps> = ({
  open,
  drafts,
  saving,
  onClose,
  onChangeDrafts,
  onSave,
}) => {
  if (!open) return null

  const totalSlots = drafts.reduce(
    (sum, r) => sum + (r.enabled ? countDaySlots(r.start_time, r.end_time, r.slot_minutes) : 0),
    0
  )
  const activeCount = drafts.filter((r) => r.enabled).length

  const applyPreset = (preset: 'weekdays' | 'monSat') => {
    onChangeDrafts((prev) =>
      prev.map((row) => ({
        ...row,
        enabled: preset === 'weekdays' ? row.day <= 4 : row.day <= 5,
        start_time: row.day === 5 && preset === 'monSat' ? '10:00' : '09:00',
        end_time: row.day === 5 && preset === 'monSat' ? '14:00' : '17:00',
        slot_minutes: 30,
      }))
    )
  }

  const copyMondayToActive = () => {
    const mon = drafts[0]
    if (!mon) return
    onChangeDrafts((prev) =>
      prev.map((row) =>
        row.enabled
          ? {
              ...row,
              start_time: mon.start_time,
              end_time: mon.end_time,
              slot_minutes: mon.slot_minutes,
            }
          : row
      )
    )
  }

  const toggleDay = (dayIdx: number) => {
    onChangeDrafts((prev) =>
      prev.map((row) => (row.day === dayIdx ? { ...row, enabled: !row.enabled } : row))
    )
  }

  const updateRowField = (
    dayIdx: number,
    field: 'start_time' | 'end_time' | 'slot_minutes',
    val: string | number
  ) => {
    onChangeDrafts((prev) =>
      prev.map((row) => (row.day === dayIdx ? { ...row, [field]: val } : row))
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4"
      onClick={onClose}
    >
      <div
        className="clinical-card animate-modal-in floating-layer flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-6 py-4">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-brand" strokeWidth={1.5} />
            <div>
              <h3 className="text-base font-semibold tracking-[-0.02em] text-brand">
                Consultation Slot Timetable Setup
              </h3>
              <p className="text-xs text-muted">
                Toggle days on or off and set consultation start time, end time, and slot duration.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[6px] px-2.5 py-1 text-xs font-medium text-muted transition-colors duration-150 hover:bg-status-danger hover:text-surface"
          >
            Close
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-tint-soft px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => applyPreset('weekdays')}
              className="rounded-[6px] border border-brand bg-tint px-3 py-1.5 text-xs font-medium text-brand transition-colors hover:bg-brand hover:text-surface"
            >
              Mon&ndash;Fri (9&ndash;5)
            </button>
            <button
              type="button"
              onClick={() => applyPreset('monSat')}
              className="rounded-[6px] border border-brand bg-surface px-3 py-1.5 text-xs font-medium text-brand transition-colors hover:bg-tint"
            >
              Mon&ndash;Sat
            </button>
            <button
              type="button"
              onClick={copyMondayToActive}
              className="rounded-[6px] border border-line bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-accent hover:text-brand"
            >
              Copy Mon Hours to Active
            </button>
          </div>
          <span className="text-xs text-muted tabular-nums">
            <strong className="font-semibold text-brand">{totalSlots} slots</strong> across{' '}
            {activeCount} active day(s)
          </span>
        </div>

        <form onSubmit={onSave} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-line bg-tint-soft text-[11px] font-medium uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-5 py-3">Day</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Start Time</th>
                  <th className="px-4 py-3">End Time</th>
                  <th className="px-4 py-3">Slot Duration</th>
                  <th className="px-4 py-3 text-right">Slots</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {drafts.map((row) => {
                  const dayInfo = DAYS[row.day]
                  const slots = row.enabled
                    ? countDaySlots(row.start_time, row.end_time, row.slot_minutes)
                    : 0
                  return (
                    <tr
                      key={row.day}
                      className={`transition-colors ${
                        row.enabled ? 'bg-surface hover:bg-tint-soft' : 'bg-tint-soft/50'
                      }`}
                    >
                      <td className="px-5 py-3 font-semibold text-ink">
                        {dayInfo.full}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleDay(row.day)}
                          className={`inline-flex items-center rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                            row.enabled
                              ? 'border-status-success bg-status-success text-surface'
                              : 'border-line bg-surface text-muted hover:border-brand hover:text-brand'
                          }`}
                        >
                          {row.enabled ? 'Active' : 'Off'}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="time"
                          disabled={!row.enabled}
                          value={row.start_time}
                          onChange={(e) =>
                            updateRowField(row.day, 'start_time', e.target.value)
                          }
                          className="clinical-input !py-1.5 text-xs disabled:opacity-50"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="time"
                          disabled={!row.enabled}
                          value={row.end_time}
                          onChange={(e) =>
                            updateRowField(row.day, 'end_time', e.target.value)
                          }
                          className="clinical-input !py-1.5 text-xs disabled:opacity-50"
                        />
                      </td>
                      <td className="px-4 py-3 min-w-[155px]">
                        <SelectMenu
                          disabled={!row.enabled}
                          value={row.slot_minutes}
                          onChange={(e) =>
                            updateRowField(row.day, 'slot_minutes', Number(e.target.value))
                          }
                          className="clinical-input !py-1.5 text-xs"
                        >
                          <option value={15}>15 min / slot</option>
                          <option value={20}>20 min / slot</option>
                          <option value={30}>30 min / slot</option>
                          <option value={45}>45 min / slot</option>
                          <option value={60}>60 min / slot</option>
                        </SelectMenu>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-semibold tabular-nums ${
                          row.enabled
                            ? slots > 0
                              ? 'text-brand'
                              : 'text-status-danger'
                            : 'text-muted-icon'
                        }`}
                      >
                        {row.enabled ? `${slots} slots` : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {row.enabled ? (
                          <button
                            type="button"
                            onClick={() => toggleDay(row.day)}
                            className="btn-danger-hover !px-2.5 !py-1 text-xs"
                          >
                            Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleDay(row.day)}
                            className="btn-secondary !px-2.5 !py-1 text-xs"
                          >
                            Enable
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-6 py-4">
            <span className="text-xs text-muted">
              Fixed lunch break: <strong className="font-medium text-ink">1:00 PM &ndash; 2:00 PM</strong> (automatically excluded from bookable slots).
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="btn-danger-hover"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary"
              >
                {saving ? 'Saving Timetable...' : 'Save Timetable Schedule'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
