import React from 'react'
import { Save } from 'lucide-react'
import type { ClinicSettings } from '../../types'

interface SettingsTabProps {
  settings: ClinicSettings
  onSettingsChange: (next: ClinicSettings) => void
  savingSettings: boolean
  onSaveSettings: (e: React.FormEvent) => void
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  settings,
  onSettingsChange,
  savingSettings,
  onSaveSettings,
}) => {
  return (
    <div className="w-full rounded-[10px] border border-line bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Clinic operational settings
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Configure clinic identity, appointment scheduling windows, and post-care answer matching.
          </p>
        </div>
      </div>

      <form onSubmit={onSaveSettings} className="mt-6 space-y-6">
        <div className="grid gap-6 md:grid-cols-2">
          {/* Left Column: Clinic Identity + AI Matching */}
          <div className="space-y-6">
            <div className="rounded-[10px] border border-line bg-tint p-5 space-y-3">
              <h3 className="text-sm font-semibold text-brand">Clinic identity</h3>
              <div>
                <label className="clinical-label">Clinic name</label>
                <input
                  type="text"
                  required
                  value={settings.clinic_name}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, clinic_name: e.target.value })
                  }
                  className="clinical-input"
                />
              </div>
            </div>

            <div className="rounded-[10px] border border-line bg-tint p-5 space-y-3">
              <h3 className="text-sm font-semibold text-brand">Post-care AI matching</h3>
              <div>
                <label className="clinical-label">
                  AI match sensitivity threshold (0–1)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={1}
                  required
                  value={settings.cosine_threshold}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      cosine_threshold: Number(e.target.value),
                    })
                  }
                  className="clinical-input font-mono"
                />
              </div>
            </div>
          </div>

          {/* Right Column: Scheduling Guardrails */}
          <div className="rounded-[10px] border border-line bg-tint p-5 space-y-4">
            <h3 className="text-sm font-semibold text-brand">Scheduling rules</h3>
            <div>
              <label className="clinical-label">Minimum booking notice (minutes)</label>
              <input
                type="number"
                min={0}
                required
                value={settings.min_notice_minutes}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    min_notice_minutes: Number(e.target.value),
                  })
                }
                className="clinical-input"
              />
            </div>

            <div>
              <label className="clinical-label">Late arrival grace (minutes)</label>
              <input
                type="number"
                min={0}
                required
                value={settings.late_grace_minutes}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    late_grace_minutes: Number(e.target.value),
                  })
                }
                className="clinical-input"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-line pt-5">
          <button
            type="submit"
            disabled={savingSettings}
            className="btn-primary"
          >
            <Save className="h-4 w-4" strokeWidth={1.5} />
            {savingSettings ? 'Saving...' : 'Save settings'}
          </button>
        </div>
      </form>
    </div>
  )
}
