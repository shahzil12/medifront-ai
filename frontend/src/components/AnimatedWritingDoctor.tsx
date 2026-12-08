import React from 'react'

interface AnimatedWritingDoctorProps {
  isWriting: boolean
  doctorName?: string
}

/**
 * Minimal flat-vector clinical companion rendered beside the physician EHR editor.
 * Animates pen strokes and clipboard lines strictly in brand palette colors
 * when the doctor is typing notes.
 */
export const AnimatedWritingDoctor: React.FC<AnimatedWritingDoctorProps> = ({
  isWriting,
  doctorName,
}) => {
  const shortDoctorLabel = doctorName?.trim()
    ? doctorName.trim().split(' ').slice(0, 2).join(' ')
    : 'Physician'

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={
        isWriting
          ? `${shortDoctorLabel} is writing clinical notes`
          : `${shortDoctorLabel} charting companion ready`
      }
      className={`flex items-center gap-3 rounded-[10px] border px-3 py-2 transition-colors duration-200 ease-out ${
        isWriting
          ? 'border-accent bg-tint'
          : 'border-line bg-surface'
      }`}
    >
      {/* Flat Brand-Palette SVG Physician */}
      <div className="relative h-12 w-12 shrink-0">
        <svg viewBox="0 0 88 88" className="h-full w-full" aria-hidden="true">
          <circle
            cx="44"
            cy="44"
            r="40"
            fill={isWriting ? 'var(--surface)' : 'var(--tint)'}
            stroke="var(--line)"
            strokeWidth="2"
          />

          {/* Shoulders / Coat */}
          <path
            d="M22 76 C22 61, 31 56, 44 56 C57 56, 66 61, 66 76 Z"
            fill="var(--surface)"
            stroke="var(--brand)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M37 57 L44 71 L51 57 Z" fill="var(--tint)" />

          {/* Stethoscope */}
          <path
            d="M33 58 C32 66, 37 72, 44 72 C51 72, 56 66, 55 58"
            fill="none"
            stroke="var(--brand)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="55" cy="67" r="2.5" fill="var(--accent)" />

          {/* Head */}
          <g className={isWriting ? 'doctor-head-nod' : ''}>
            <circle
              cx="44"
              cy="35"
              r="14"
              fill="var(--surface)"
              stroke="var(--brand)"
              strokeWidth="2"
            />
            <path
              d="M30 33 C30 22, 37 18, 44 18 C52 18, 58 23, 58 33 C54 29, 49 27, 44 27 C39 27, 34 29, 30 33 Z"
              fill="var(--brand)"
            />
            <circle cx={isWriting ? '39.5' : '39'} cy={isWriting ? '37.5' : '36'} r="1.5" fill="var(--ink)" />
            <circle cx={isWriting ? '49.5' : '49'} cy={isWriting ? '37.5' : '36'} r="1.5" fill="var(--ink)" />
            <path
              d="M40.5 43 Q44 45 47.5 43"
              fill="none"
              stroke="var(--brand)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </g>

          {/* Clipboard */}
          <g transform="translate(17, 52)">
            <rect
              x="0"
              y="3"
              width="23"
              height="27"
              rx="4"
              fill="var(--surface)"
              stroke="var(--brand)"
              strokeWidth="1.8"
            />
            <rect x="7" y="0" width="9" height="4.5" rx="1.5" fill="var(--accent)" />
            <line x1="5" y1="11" x2="18" y2="11" stroke="var(--line)" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="5" y1="16" x2="18" y2="16" stroke="var(--line)" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="5" y1="21" x2="15" y2="21" stroke="var(--line)" strokeWidth="1.8" strokeLinecap="round" />

            {isWriting && (
              <>
                <line
                  x1="5"
                  y1="11"
                  x2="18"
                  y2="11"
                  stroke="var(--brand)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="doctor-ink-line"
                />
                <line
                  x1="5"
                  y1="16"
                  x2="18"
                  y2="16"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="doctor-ink-line-delay"
                />
              </>
            )}
          </g>

          {/* Pen + Hand */}
          <g className={isWriting ? 'doctor-write-arm' : ''}>
            <path d="M36 66 L54 58" stroke="var(--brand)" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="53" cy="60" r="3.8" fill="var(--tint)" stroke="var(--brand)" strokeWidth="1.8" />
          </g>
        </svg>
      </div>

      {/* Status text */}
      <div className="min-w-[112px]">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-block h-1.5 w-1.5 rounded-full transition-colors duration-200 ${
              isWriting ? 'bg-brand' : 'bg-muted-icon'
            }`}
          />
          <span className="text-xs font-medium text-ink">
            {isWriting ? 'Writing notes' : 'Chart ready'}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
          {isWriting ? (
            <>
              <span>Recording EHR</span>
              <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                <span className="typing-dot" />
                <span className="typing-dot typing-dot-2" />
                <span className="typing-dot typing-dot-3" />
              </span>
            </>
          ) : (
            <span>Start typing notes…</span>
          )}
        </div>
      </div>
    </div>
  )
}
